import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { areas, ssoSessions, users } from "@/lib/db/schema";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { settings, type finish } from "@/lib/entra";

export type Role = "admin" | "editor" | "leitor";
export interface SessionUser {
  uid: string;
  email: string;
  role: Role;
}

const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const validRole = (value: string): value is Role =>
  value === "admin" || value === "editor" || value === "leitor";

type Profile = NonNullable<Awaited<ReturnType<typeof finish>>>;

export async function startSession(profile: Profile): Promise<boolean> {
  const { identity, email, name, expires } = profile;
  // Área vinda do grupo do Entra só vale se existir no banco; senão mantém o padrão.
  const [known] = profile.area
    ? await db.select({ slug: areas.slug }).from(areas).where(eq(areas.slug, profile.area)).limit(1)
    : [];
  const area = known?.slug;
  const maxAge = Math.min(3600, Math.floor(expires - Date.now() / 1000));
  if (!Number.isFinite(maxAge) || maxAge <= 0) return false;

  // O e-mail nunca seleciona uma conta. Conflitos exigem conferência manual.
  const lookup = () => db.select({ id: users.id, role: users.role, status: users.status })
    .from(users).where(eq(users.entraIdentity, identity)).limit(1);
  let [user] = await lookup();
  if (!user && email) {
    await db.insert(users).values({
      id: randomUUID(), entraIdentity: identity, email, name: name || email,
      role: "leitor", status: "active", createdAt: new Date().toISOString(),
      ...(area && { onboardingTrack: area }),
    }).onConflictDoNothing();
    [user] = await lookup();
  }
  if (!user || user.status !== "active" || !validRole(user.role)) return false;
  // O grupo do Entra é a fonte da área: sincroniza a cada login.
  if (area) await db.update(users).set({ onboardingTrack: area }).where(eq(users.id, user.id));

  const store = await cookies();
  const token = randomBytes(32).toString("base64url");
  const previous = store.get(SESSION_COOKIE)?.value;
  const now = new Date();
  await db.batch([
    db.delete(ssoSessions).where(lte(ssoSessions.expiresAt, now)),
    db.delete(ssoSessions).where(eq(ssoSessions.digest, digest(previous ?? ""))),
    db.insert(ssoSessions).values({
      digest: digest(token), userId: user.id, identity,
      expiresAt: new Date(now.getTime() + maxAge * 1000),
    }),
  ]);
  store.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge,
  });
  return true;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const config = settings();
  if (!token || !config || !/^[\w-]{43}$/.test(token)) return null;
  const [row] = await db.select({
    uid: users.id, email: users.email, role: users.role, identity: ssoSessions.identity,
  }).from(ssoSessions).innerJoin(users, eq(users.id, ssoSessions.userId))
    .where(and(eq(ssoSessions.digest, digest(token)), gt(ssoSessions.expiresAt, new Date()),
      eq(users.status, "active"), eq(users.entraIdentity, ssoSessions.identity))).limit(1);
  if (!row || !row.identity.startsWith(config.tenant + ":") || !validRole(row.role)) return null;
  return { uid: row.uid, email: row.email, role: row.role };
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(ssoSessions).where(eq(ssoSessions.digest, digest(token)));
  store.set(SESSION_COOKIE, "", {
    path: "/", maxAge: 0, secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax",
  });
}
