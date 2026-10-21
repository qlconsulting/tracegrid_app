import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { AUTHORIZED_EMAIL, TRACEGRID_APP_ID, TRACEGRID_BASE_ID } from "../lib/tracegrid/access-policy";
import { requireAccount, requireAdministrator } from "../lib/tracegrid/runtime/engine";
import { findEnabledListedUser, listedAccount, normalizeLoginEmail, sessionMatchesListedUser } from "../lib/tracegrid/runtime/listed-user";

const envKeys = ["TEABLE_API_URL", "TEABLE_APP_TOKEN", "TEABLE_APP_ID", "TEABLE_BASE_ID"];
let originalEnv: Record<string, string | undefined>;
const originalFetch = globalThis.fetch;
const customer = { __id: "recListedUser12345", Email: "Casey@Example.com", Role: "User", Enabled: true };
const chosenAdmin = { __id: "recPreviewAdmin12345", Email: AUTHORIZED_EMAIL, Role: "Administrator", Enabled: true };

beforeEach(() => {
  originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { TEABLE_API_URL: "https://teable.example.test", TEABLE_APP_TOKEN: "controlled-directory-key", TEABLE_APP_ID: TRACEGRID_APP_ID, TEABLE_BASE_ID: TRACEGRID_BASE_ID });
});
afterEach(() => {
  for (const key of envKeys) { if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key]; }
  globalThis.fetch = originalFetch;
});

test("login addresses stay exact and unsafe text is refused", () => {
  assert.equal(normalizeLoginEmail("  Casey@Example.com "), "casey@example.com");
  for (const value of ["", "not-an-email", "a@b", "user@example.com'", "user@example..com", ".user@example.com", "user@.example.com"]) {
    assert.equal(normalizeLoginEmail(value), null);
  }
});

test("customers are users, and only a chosen email can be an administrator", () => {
  assert.deepEqual(listedAccount([customer], "casey@example.com"), { id: customer.__id, email: "casey@example.com", role: "User" });
  assert.deepEqual(listedAccount([chosenAdmin], AUTHORIZED_EMAIL), { id: chosenAdmin.__id, email: AUTHORIZED_EMAIL, role: "Administrator" });
  assert.equal(listedAccount([{ ...customer, Role: "Administrator" }], "casey@example.com"), null);
  for (const rows of [
    [{ ...customer, Enabled: false }],
    [{ ...customer, Enabled: "true" }],
    [{ ...customer, Role: "Member" }],
    [{ ...customer, __id: "user-1" }],
    [{ ...customer, Email: "other@example.com" }],
    [customer, customer],
    [],
  ]) assert.equal(listedAccount(rows, "casey@example.com"), null);
  assert.equal(listedAccount([customer], "other@example.com"), null);
});

test("the directory query matches one email and refuses a missing, disabled, or duplicate account", async () => {
  const queries: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const { sql } = JSON.parse(String(options?.body)) as { sql: string };
    queries.push(sql);
    if (sql.includes("casey@example.com")) {
      assert.match(sql, /LOWER\("Email"\) = 'casey@example.com'/);
      assert.match(sql, /LIMIT 2/);
      return Response.json({ rows: [customer] });
    }
    if (sql.includes("missing@example.com")) return Response.json({ rows: [] });
    if (sql.includes("disabled@example.com")) return Response.json({ rows: [{ ...customer, Email: "disabled@example.com", Enabled: false }] });
    if (sql.includes("duplicate@example.com")) return Response.json({ rows: [customer, { ...customer, __id: "recSecondUser123456", Email: "duplicate@example.com" }] });
    return Response.json({ rows: [] });
  };
  assert.deepEqual(await findEnabledListedUser(" Casey@Example.com "), { id: customer.__id, email: "casey@example.com", role: "User" });
  assert.equal(await findEnabledListedUser("missing@example.com"), null);
  assert.equal(await findEnabledListedUser("disabled@example.com"), null);
  assert.equal(await findEnabledListedUser("duplicate@example.com"), null);
  assert.equal(queries.length, 4);
});

test("the owner's Google addresses sign in as the one administrator record", async () => {
  const queries: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const { sql } = JSON.parse(String(options?.body)) as { sql: string };
    queries.push(sql);
    return Response.json({ rows: sql.includes(AUTHORIZED_EMAIL) ? [chosenAdmin] : [] });
  };
  const signedIn = await findEnabledListedUser("Quintin@QLConsulting.com");
  assert.deepEqual(signedIn, { id: chosenAdmin.__id, email: AUTHORIZED_EMAIL, role: "Administrator" });
  assert.match(queries[0], new RegExp(`LOWER\\("Email"\\) = '${AUTHORIZED_EMAIL}'`));
  assert.equal(sessionMatchesListedUser("recGoogleUser12345", "quintin@qlconsulting.com", signedIn), true);
  assert.equal(sessionMatchesListedUser("recGoogleUser12345", "quintin@leveragelab.ai", signedIn), true);
  assert.equal(sessionMatchesListedUser(chosenAdmin.__id, AUTHORIZED_EMAIL, signedIn), true);
  assert.equal(sessionMatchesListedUser("recOtherUser123456", "casey@example.com", { id: customer.__id, email: "casey@example.com", role: "User" }), false);
});

test("a customer can use a TraceGrid account, and only a chosen administrator email can administer", () => {
  const customerIdentity = { subject: customer.__id, email: "casey@example.com", role: "user" as const };
  assert.doesNotThrow(() => requireAccount(customerIdentity));
  assert.throws(() => requireAdministrator(customerIdentity), { code: "permission_denied" });
  assert.throws(() => requireAdministrator({ subject: customer.__id, email: "casey@example.com", role: "administrator" }), { code: "permission_denied" });
  assert.throws(() => requireAccount({ subject: "recWorker123456789", email: "casey@example.com", role: "worker" }), { code: "permission_denied" });
  assert.doesNotThrow(() => requireAdministrator({ subject: chosenAdmin.__id, email: AUTHORIZED_EMAIL, role: "administrator" }));
  assert.throws(() => requireAdministrator({ subject: chosenAdmin.__id, email: "quintin@leveragelab.com", role: "administrator" }), { code: "permission_denied" });
});
