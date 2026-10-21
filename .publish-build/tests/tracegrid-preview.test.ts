import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createPreviewSessionToken, developerPreviewEnabled, findPreviewAdministrator, readPreviewSessionToken, PREVIEW_SESSION_MAX_AGE } from "../lib/tracegrid/preview-session";
import { AUTHORIZED_EMAIL, TRACEGRID_APP_ID, TRACEGRID_BASE_ID } from "../lib/tracegrid/access-policy";
import { requestIdentity, withIdentityScope } from "../lib/tracegrid/runtime/identity-scope";

const envKeys = ["NODE_ENV", "TEABLE_API_URL", "TEABLE_APP_TOKEN", "TEABLE_APP_ID", "TEABLE_BASE_ID"];
let originalEnv: Record<string, string | undefined>;
const originalFetch = globalThis.fetch;
const user = { id: "recPreviewAdmin12345", email: AUTHORIZED_EMAIL, profile: { name: "Quintin", provider: "developer-preview" as const } };
const now = 1800000000000;
beforeEach(() => {
  originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { NODE_ENV: "development", TEABLE_API_URL: "https://teable.example.test", TEABLE_APP_TOKEN: "controlled-preview-signing-key", TEABLE_APP_ID: TRACEGRID_APP_ID, TEABLE_BASE_ID: TRACEGRID_BASE_ID });
});
afterEach(() => {
  for (const key of envKeys) { if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key]; }
  globalThis.fetch = originalFetch;
});

test("identity checks are shared within a request and isolated across concurrent requests", async () => {
  let firstChecks = 0; let secondChecks = 0;
  const first = withIdentityScope(async () => {
    const load = async () => { firstChecks++; return { subject: "first", email: AUTHORIZED_EMAIL, role: "administrator" as const }; };
    return Promise.all([requestIdentity(load), requestIdentity(load)]);
  });
  const second = withIdentityScope(async () => {
    const load = async () => { secondChecks++; return null; };
    return Promise.all([requestIdentity(load), requestIdentity(load)]);
  });
  const [allowed, denied] = await Promise.all([first(), second()]);
  assert.equal(firstChecks, 1); assert.equal(secondChecks, 1);
  assert.equal(allowed[0]?.subject, "first"); assert.deepEqual(denied, [null, null]);
  await first(); assert.equal(firstChecks, 2, "A new request must recheck permissions");
});

test("developer sessions identify the administrator and last no longer than one hour", async () => {
  const token = await createPreviewSessionToken(user, now);
  assert.equal(token.split(".").length, 2, "A preview cookie must not be a native app-session JWT");
  assert.deepEqual(await readPreviewSessionToken(token, now), user);
  assert.deepEqual(await readPreviewSessionToken(token, now + (PREVIEW_SESSION_MAX_AGE - 1) * 1000), user);
  assert.equal(await readPreviewSessionToken(token, now + PREVIEW_SESSION_MAX_AGE * 1000), null);
  assert.equal(await readPreviewSessionToken(token, now - 1000), null);
});

test("modified, malformed, and unsigned preview cookies cannot authenticate", async () => {
  const token = await createPreviewSessionToken(user, now);
  const [payload, signature] = token.split(".");
  const changed = JSON.parse(Buffer.from(payload, "base64url").toString()); changed.email = "another@example.test";
  for (const value of [undefined, "", "true", payload, `${payload}.invalid`, `${token}.extra`, `${Buffer.from(JSON.stringify(changed)).toString("base64url")}.${signature}`, "x".repeat(4097)]) {
    assert.equal(await readPreviewSessionToken(value, now), null);
  }
});

test("production and non-development environments reject preview login and existing cookies", async () => {
  const token = await createPreviewSessionToken(user, now);
  let requests = 0; globalThis.fetch = async () => { requests++; throw new Error("Unexpected request"); };
  for (const environment of ["production", "test", "preview", undefined]) {
    if (environment) Object.assign(process.env, { NODE_ENV: environment }); else Reflect.deleteProperty(process.env, "NODE_ENV");
    assert.equal(developerPreviewEnabled(), false);
    assert.equal(await readPreviewSessionToken(token, now), null);
    await assert.rejects(() => createPreviewSessionToken(user, now), /undeployed preview/);
    await assert.rejects(findPreviewAdministrator, /undeployed preview/);
  }
  assert.equal(requests, 0);
});

test("preview access is bound to the requested account, app, base, and signing key", async () => {
  await assert.rejects(() => createPreviewSessionToken({ ...user, email: "quintin@leveragelabe.ai" }, now), /invalid/);
  const token = await createPreviewSessionToken(user, now);
  process.env.TEABLE_APP_ID = "appAnotherApplication";
  assert.equal(await readPreviewSessionToken(token, now), null);
  process.env.TEABLE_APP_ID = TRACEGRID_APP_ID; process.env.TEABLE_BASE_ID = "bseAnotherBase";
  assert.equal(await readPreviewSessionToken(token, now), null);
  process.env.TEABLE_BASE_ID = TRACEGRID_BASE_ID; process.env.TEABLE_APP_TOKEN = "rotated-controlled-key";
  assert.equal(await readPreviewSessionToken(token, now), null);
});

test("preview entry uses the enabled Administrator record and never creates a user", async () => {
  const requests: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const { sql } = JSON.parse(String(options?.body)); requests.push(sql);
    assert(sql.includes(`"Email" = '${AUTHORIZED_EMAIL}'`));
    assert(sql.includes(`"Role" = 'Administrator' AND "Enabled" = TRUE`));
    return Response.json({ rows: [{ __id: user.id, Email: AUTHORIZED_EMAIL, Name: "Quintin" }] });
  };
  assert.deepEqual(await findPreviewAdministrator(), user); assert.equal(requests.length, 1);
  globalThis.fetch = async () => Response.json({ rows: [] });
  await assert.rejects(findPreviewAdministrator, /administrator could not be found/);
});
