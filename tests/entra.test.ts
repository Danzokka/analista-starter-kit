import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import * as oidc from "openid-client";
import { begin, finish, hostMatches, settings } from "../lib/entra";

const tenant = "11111111-1111-1111-1111-111111111111";
const client = "22222222-2222-2222-2222-222222222222";
const oid = "33333333-3333-3333-3333-333333333333";
const env = {
  NODE_ENV: "test" as const, ENTRA_TENANT_ID: tenant, ENTRA_CLIENT_ID: client,
  ENTRA_APP_ORIGIN: "https://app.example", ENTRA_CLIENT_SECRET: "mock",
};
const s = settings(env)!;

test("configuração incompleta ou insegura mantém o SSO desligado", () => {
  assert.equal(settings({ ...env, ENTRA_CLIENT_SECRET: "" }), null);
  assert.equal(settings({ ...env, ENTRA_APP_ORIGIN: "http://app.example" }), null);
});

const issuer = "https://id.example";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");

async function simulate(overrides = {}, badState = false, badSignature = false) {
  const config = new oidc.Configuration({
    issuer, authorization_endpoint: issuer + "/authorize", token_endpoint: issuer + "/token",
    jwks_uri: issuer + "/keys",
  }, client, s.secret);
  oidc.enableNonRepudiationChecks(config);
  const { url, flow } = await begin(config, s.origin);
  const { state, nonce, verifier } = JSON.parse(flow);
  assert.equal(url.searchParams.get("code_challenge"), await oidc.calculatePKCECodeChallenge(verifier));
  const now = Math.floor(Date.now() / 1000);
  const body = encode({ alg: "RS256", kid: "test" }) + "." + encode({
    iss: issuer, sub: "sub", aud: client, tid: tenant, oid, roles: ["Onboarding.Access"], email: "TESTE@example.invalid", nonce, iat: now, exp: now + 300, ...overrides,
  });
  const signature = sign("sha256", Buffer.from(badSignature ? "invalid" : body), privateKey);
  config[oidc.customFetch] = async (input) => {
    if (String(input).endsWith("/keys")) return Response.json({
      keys: [{ ...publicKey.export({format:"jwk"}), kid:"test", alg:"RS256" }],
    });
    return Response.json({ access_token:"mock", token_type:"Bearer", id_token:body+"."+signature.toString("base64url") });
  };
  return finish(config, s, "?code=mock&state=" + (badState ? "wrong" : state), flow);
}

test("identidade autorizada retorna chave por diretório e objeto", async () => {
  const result = await simulate();
  assert.equal(result?.identity, tenant + ":" + oid);
  assert.equal(result?.email, "teste@example.invalid");
});
test("nega tenant, objeto ou autorização inválidos", async () => {
  for (const claims of [{tid: client}, {oid: "x"}, {roles: []}, {roles: ["admin"]}, {roles: undefined}]) {
    assert.equal(await simulate(claims), null);
  }
});
test("grupos mapeados definem acesso e área", async () => {
  const dev = "44444444-4444-4444-4444-444444444444", infra = "55555555-5555-5555-5555-555555555555";
  const g = settings({ ...env, ENTRA_GROUP_AREAS: JSON.stringify({ [dev]: "dev", [infra]: "infra" }) })!;
  assert.deepEqual(g.groupAreas, { [dev]: "dev", [infra]: "infra" });
  assert.equal(settings({ ...env, ENTRA_GROUP_AREAS: "{ruim" }), null);
  Object.assign(s, { groupAreas: g.groupAreas });
  try {
    assert.equal((await simulate({ groups: [infra.toUpperCase()], roles: undefined }))?.area, "infra");
    for (const claims of [{ groups: [] }, { groups: ["66666666-6666-6666-6666-666666666666"] }, { groups: undefined }]) {
      assert.equal(await simulate({ roles: undefined, ...claims }), null);
    }
  } finally { Object.assign(s, { groupAreas: {} }); }
});
test("aceita UPN como contato sem usá-lo como identificador", async () => {
  const profile = await simulate({email: undefined, preferred_username: "UPN@example.invalid"});
  assert.equal(profile?.email, "upn@example.invalid");
  assert.equal(profile?.identity, tenant + ":" + oid);
});
test("rejeita estado, nonce, audiência, emissor e assinatura inválidos", async () => {
  await assert.rejects(simulate({}, true));
  await assert.rejects(simulate({nonce:"wrong"}));
  await assert.rejects(simulate({aud:"wrong"}));
  await assert.rejects(simulate({iss:"https://other.example"}));
  await assert.rejects(simulate({}, false, true));
});

test("origem vem do Host repassado pelo proxy", () => {
  assert.equal(hostMatches(new Headers({ host: "app.example" }), s), true);
  assert.equal(hostMatches(new Headers({ host: "pod-1:3000", "x-forwarded-host": "app.example" }), s), true);
  assert.equal(hostMatches(new Headers({ host: "pod-1:3000" }), s), false);
});
