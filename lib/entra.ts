import * as oidc from "openid-client";

const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const callbackPath = "/api/sso/microsoft/callback";
export const flowCookie = process.env.NODE_ENV === "production" ? "__Host-entra-flow" : "entra-flow";

export function settings(env: NodeJS.ProcessEnv = process.env) {
  const tenant = env.ENTRA_TENANT_ID?.toLowerCase();
  const client = env.ENTRA_CLIENT_ID;
  const secret = env.ENTRA_CLIENT_SECRET;
  const origin = env.ENTRA_APP_ORIGIN;
  if (!tenant || !guid.test(tenant) || !client || !guid.test(client) || !secret || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || (url.protocol !== "https:" &&
        !(env.NODE_ENV !== "production" && origin === "http://localhost:3000"))) return null;
    return { tenant, client, secret, origin };
  } catch {
    return null;
  }
}

type Settings = NonNullable<ReturnType<typeof settings>>;

export async function provider(s: Settings) {
  const issuer = new URL(`https://login.microsoftonline.com/${s.tenant}/v2.0`);
  const config = await oidc.discovery(issuer, s.client, { id_token_signed_response_alg: "RS256" },
    oidc.ClientSecretPost(s.secret));
  oidc.enableNonRepudiationChecks(config);
  return config;
}

export async function begin(config: oidc.Configuration, origin: string) {
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const url = oidc.buildAuthorizationUrl(config, {
    scope: "openid profile email", response_type: "code", response_mode: "query",
    redirect_uri: origin + callbackPath, state, nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
  });
  return { url, flow: JSON.stringify({ verifier, state, nonce, expires: Date.now() + 600_000 }) };
}

export async function finish(config: oidc.Configuration, s: Settings, query: string, flow: string) {
  const { verifier, state, nonce, expires } = JSON.parse(flow);
  if (![verifier, state, nonce].every(v => typeof v === "string" && v.length >= 32) ||
      !Number.isFinite(expires) || expires <= Date.now()) return null;
  const url = new URL(s.origin + callbackPath + query);
  const tokens = await oidc.authorizationCodeGrant(config, url, {
    pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (claims?.tid !== s.tenant || typeof claims.oid !== "string" || !guid.test(claims.oid) ||
      !Array.isArray(claims.roles) || !claims.roles.includes("Onboarding.Access")) return null;
  const email = [claims.email, claims.preferred_username].find(
    (v): v is string => typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(v)
  )?.toLowerCase();
  return {
    identity: s.tenant + ":" + claims.oid.toLowerCase(),
    email,
    name: typeof claims.name === "string" ? claims.name.trim().slice(0, 150) : "",
    expires: claims.exp,
  };
}
