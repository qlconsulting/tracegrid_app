import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { AUTHORIZED_EMAIL, TRACEGRID_APP_ID, TRACEGRID_BASE_ID } from "../lib/tracegrid/access-policy";
import { requireAdministrator } from "../lib/tracegrid/runtime/engine";
import { findEnabledListedUser, listedAdministrator, normalizeLoginEmail } from "../lib/tracegrid/runtime/listed-user";

const envKeys = ["TEABLE_API_URL", "TEABLE_APP_TOKEN", "TEABLE_APP_ID", "TEABLE_BASE_ID"];
let originalEnv: Record<string, string | undefined>;
const originalFetch = globalThis.fetch;
const listed = { __id: "recListedUser12345", Email: "Casey@Example.com", Role: "Administrator", Enabled: true };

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

test("one enabled Administrator row is the only directory match", () => {
  assert.deepEqual(listedAdministrator([listed], "casey@example.com"), { id: listed.__id, email: "casey@example.com", role: "Administrator" });
  for (const rows of [
    [{ ...listed, Enabled: false }],
    [{ ...listed, Enabled: "true" }],
    [{ ...listed, Role: "Member" }],
    [{ ...listed, __id: "user-1" }],
    [{ ...listed, Email: "other@example.com" }],
    [listed, listed],
    [],
  ]) assert.equal(listedAdministrator(rows, "casey@example.com"), null);
  assert.equal(listedAdministrator([listed], "other@example.com"), null);
});

test("the directory query matches one email and refuses a missing, disabled, or duplicate account", async () => {
  const queries: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const { sql } = JSON.parse(String(options?.body)) as { sql: string };
    queries.push(sql);
    if (sql.includes("casey@example.com")) {
      assert.match(sql, /LOWER\("Email"\) = 'casey@example.com'/);
      assert.match(sql, /LIMIT 2/);
      return Response.json({ rows: [listed] });
    }
    if (sql.includes("missing@example.com")) return Response.json({ rows: [] });
    if (sql.includes("disabled@example.com")) return Response.json({ rows: [{ ...listed, Email: "disabled@example.com", Enabled: false }] });
    if (sql.includes("duplicate@example.com")) return Response.json({ rows: [listed, { ...listed, __id: "recSecondUser123456", Email: "duplicate@example.com" }] });
    return Response.json({ rows: [] });
  };
  assert.deepEqual(await findEnabledListedUser(" Casey@Example.com "), { id: listed.__id, email: "casey@example.com", role: "Administrator" });
  assert.equal(await findEnabledListedUser("missing@example.com"), null);
  assert.equal(await findEnabledListedUser("disabled@example.com"), null);
  assert.equal(await findEnabledListedUser("duplicate@example.com"), null);
  assert.equal(queries.length, 4);
});

test("an unlisted email cannot administer, and a directory administrator can", () => {
  const directory = { subject: listed.__id, email: "casey@example.com", role: "administrator" as const, directory: "tracegrid-users" as const };
  assert.doesNotThrow(() => requireAdministrator(directory));
  assert.throws(() => requireAdministrator({ ...directory, directory: undefined }), { code: "permission_denied" });
  assert.throws(() => requireAdministrator({ subject: "recWorker123456789", email: "casey@example.com", role: "worker", directory: "tracegrid-users" }), { code: "permission_denied" });
  assert.doesNotThrow(() => requireAdministrator({ subject: "recPreviewAdmin12345", email: AUTHORIZED_EMAIL, role: "administrator" }));
  assert.throws(() => requireAdministrator({ subject: "recPreviewAdmin12345", email: "quintin@leveragelab.com", role: "administrator" }), { code: "permission_denied" });
});
