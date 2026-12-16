import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, ssoSessions } from "@/lib/db/schema";
import type { UserRow } from "@/lib/db/schema";
import {
  getSessionUser,
  type Role,
} from "@/lib/auth";

/**
 * Camada de acesso a usuários da área interna. As actions e páginas do /admin
 * consomem só estas funções.
 */

export type { UserRow };

export async function listUsers(): Promise<UserRow[]> {
  return db.select().from(users).orderBy(asc(users.createdAt));
}

export async function getUserById(id: string): Promise<UserRow | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function setUserRole(id: string, role: Role): Promise<void> {
  await db.update(users).set({ role }).where(eq(users.id, id));
}

export async function setUserTrack(id: string, track: string): Promise<void> {
  await db.update(users).set({ onboardingTrack: track }).where(eq(users.id, id));
}

/** A própria pessoa edita seu nome de exibição (usado em /conta). */
export async function setUserName(id: string, name: string): Promise<void> {
  await db.update(users).set({ name: name.trim() }).where(eq(users.id, id));
}

/** Atualiza nome + foto (avatar) da própria pessoa. */
export async function setUserProfile(
  id: string,
  name: string,
  avatarUrl: string,
): Promise<void> {
  await db
    .update(users)
    .set({ name: name.trim(), avatarUrl })
    .where(eq(users.id, id));
}

export async function suspendUser(id: string): Promise<void> {
  await db.batch([
    db.update(users).set({ status: "disabled" }).where(eq(users.id, id)),
    db.delete(ssoSessions).where(eq(ssoSessions.userId, id)),
  ]);
}

export async function restoreUser(id: string): Promise<void> {
  await db.update(users).set({ status: "active" })
    .where(and(eq(users.id, id), eq(users.status, "disabled")));
}

export async function countAdmins(): Promise<number> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")));
  return rows.length;
}

/**
 * Guard para server actions: confirma no banco (revogação imediata) que o
 * usuário logado existe, está ativo e tem um dos papéis permitidos.
 */
export async function requireRole(
  ...allowed: Role[]
): Promise<UserRow | null> {
  const session = await getSessionUser();
  if (!session) return null;
  const row = await getUserById(session.uid);
  if (!row || row.status !== "active") return null;
  if (!allowed.includes(row.role as Role)) return null;
  return row;
}
