import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { createMcpTokenCipher, normalizeAccessToken } from '../lib/tracegrid/runtime/mcp-token';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createRuntimeService } from '../lib/tracegrid/runtime/service';
import { aliasSchema } from '../lib/tracegrid/runtime/validation';
import type { Connection, Identity, ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';

function fixture(actor: Identity | null = administrator) {
  const rows: Commit[] = [seedCommit()];
  rows[0].state.connections = []; rows[0].state.tools = []; rows[0].state.grants = []; rows[0].state.tasks = [];
  let failWrites = false;
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (failWrites || rows.some(row => row.version === commit.version)) throw new Error('Rejected commit'); rows.push(structuredClone(commit)); },
    async completions() { return []; },
  };
  const cipher = createMcpTokenCipher(() => Buffer.alloc(32, 7).toString('base64'));
  const store = createDurableStore(journal);
  let contacts = 0;
  const adapter: ToolAdapter = { async check() { contacts++; return { tools: [] }; }, async execute() { throw new Error('No task expected'); } };
  const service = createRuntimeService({ identity: { authenticate: async () => actor }, store, adapters: { mcp: adapter, api: adapter, managed: adapter }, allowedOrigins: store.approvedOrigins, approveOrigin: store.approveOrigin, sealMcpToken: cipher.seal });
  return { rows, journal, store, cipher, service, get contacts() { return contacts; }, failWrites() { failWrites = true; } };
}
const newMcp = { action: 'configure-mcp', endpoint: 'https://provider.example/mcp', accessToken: 'controlled-private-access-token' };
async function savedConnection(f: ReturnType<typeof fixture>, input: Record<string, unknown> = newMcp) {
  return (await f.service.command(input) as { connection: Connection }).connection;
}

test('MCP saves with only URL and token, persists ciphertext and excludes it from all browser responses', async () => {
  const f = fixture(); const response = await savedConnection(f);
  assert.equal(response.name, 'provider.example'); assert.equal(response.credential.kind, 'oauth');
  assert.equal(response.health, 'Not configured'); assert.equal(response.lastCheckedAt, null); assert.equal(f.contacts, 0);
  assert((await f.store.approvedOrigins()).includes('https://provider.example'));
  const serialized = JSON.stringify(f.rows);
  assert(!serialized.includes(newMcp.accessToken)); assert(serialized.includes('encryptedToken'));
  const restarted = createDurableStore(f.journal);
  const persisted = await restarted.getConnection(response.id);
  assert.equal(persisted?.credential.kind, 'oauth');
  if (persisted?.credential.kind !== 'oauth') throw new Error('Expected stored token');
  assert.equal(f.cipher.open(persisted.credential), newMcp.accessToken);
  for (const result of [response, await restarted.registry(administrator), await f.service.registry()]) {
    assert(!JSON.stringify(result).includes('encryptedToken')); assert(!JSON.stringify(result).includes(newMcp.accessToken));
  }
});

test('blank token retains only the same server credential; replacement persists and invalidates old grants', async () => {
  const f = fixture(); const first = await savedConnection(f);
  const retained = await savedConnection(f, { action: 'configure-mcp', connectionId: first.id, endpoint: first.endpoint });
  assert.equal(retained.revision, first.revision + 1);
  await assert.rejects(() => savedConnection(f, { action: 'configure-mcp', connectionId: first.id, endpoint: 'https://another.example/mcp' }), { code: 'authentication_required' });
  await assert.rejects(() => savedConnection(f, { action: 'configure-mcp', connectionId: first.id, endpoint: `${first.endpoint}/different-path` }), { code: 'authentication_required' });
  const replaced = await savedConnection(f, { ...newMcp, connectionId: first.id, endpoint: 'https://another.example/mcp', accessToken: 'replacement-token' });
  const persisted = await f.store.getConnection(first.id);
  assert.equal(persisted?.credential.kind, 'oauth');
  if (persisted?.credential.kind !== 'oauth') throw new Error('Expected stored token');
  assert.equal(f.cipher.open(persisted.credential), 'replacement-token');
  assert.equal(replaced.revision, retained.revision + 1); assert.equal(replaced.lastCheckedAt, null);
  await f.store.deleteConnection(first.id, administrator);
  assert.equal(await f.store.getConnection(first.id), null);
  assert.equal((await f.service.registry()).connections.length, 0);
});

test('MCP rejects missing tokens, header injection, unsafe URLs, credential-envelope injection and old configuration', async () => {
  const f = fixture();
  for (const accessToken of [undefined, '', ' ', 'token\r\nInjected: value', 'has spaces', 'token\u0000']) {
    await assert.rejects(() => savedConnection(f, { ...newMcp, accessToken }));
  }
  for (const endpoint of ['http://provider.example/mcp', 'https://127.0.0.1/mcp', 'https://localhost/mcp', 'https://user:pass@provider.example/mcp', 'https://provider.example:444/mcp', 'https://provider.example/mcp?token=value', 'https://provider.example/mcp#token']) {
    await assert.rejects(() => savedConnection(f, { ...newMcp, endpoint }), { code: 'destination_blocked' });
  }
  await assert.rejects(() => savedConnection(f, { ...newMcp, credential: { encryptedToken: 'forged' } }), { code: 'invalid_arguments' });
  await assert.rejects(() => f.service.command({ action: 'configure', connection: { name: 'Legacy', kind: 'mcp', transport: 'streamable-http', endpoint: newMcp.endpoint, enabled: true, credential: { kind: 'none' } } }), { code: 'invalid_arguments' });
  assert.equal(f.rows.length, 1); assert.equal(f.contacts, 0);
  for (const alias of ['TEABLE_APP_TOKEN', 'MCP_TOKEN_VAULT_KEY', 'TRACEGRID_MCP_TOKEN_VAULT_KEY']) assert(!aliasSchema.safeParse(alias).success);
});

test('only an authenticated administrator can save OAuth tokens; storage failures never report success', async () => {
  for (const actor of [null, { ...administrator, role: 'worker' as const }]) {
    const f = fixture(actor);
    await assert.rejects(() => savedConnection(f)); assert.equal(f.rows.length, 1);
  }
  const f = fixture(); f.failWrites();
  await assert.rejects(() => savedConnection(f), { code: 'storage_unavailable' });
  assert.equal((await f.store.registry(administrator)).connections.length, 0);
});

test('OAuth encryption rejects tampering, a changed destination, connection transplant and wrong keys', () => {
  const cipher = createMcpTokenCipher(() => Buffer.alloc(32, 3).toString('base64'));
  const sealed = cipher.seal('Bearer opaque.token-with_symbols+/=', 'connection-a', newMcp.endpoint);
  assert.equal(cipher.open(sealed), 'opaque.token-with_symbols+/=');
  const second = cipher.seal('opaque.token-with_symbols+/=', 'connection-a', newMcp.endpoint);
  assert.notEqual(sealed.encryptedToken, second.encryptedToken);
  for (const changed of [{ ...sealed, alias: 'connection-b' }, { ...sealed, audience: 'https://another.example/mcp' }, { ...sealed, encryptedToken: sealed.encryptedToken!.replace(/^v1\.(.)/, (_match, first: string) => `v1.${first === 'X' ? 'Y' : 'X'}`) }, { ...sealed, encryptedToken: undefined }]) {
    assert.throws(() => cipher.open(changed), { code: 'authentication_required' });
  }
  assert.throws(() => createMcpTokenCipher(() => Buffer.alloc(32, 4).toString('base64')).open(sealed), { code: 'authentication_required' });
  assert.throws(() => createMcpTokenCipher(() => undefined).seal('token', 'id', newMcp.endpoint), { code: 'authentication_required' });
  assert.equal(normalizeAccessToken('  Bearer jwt.token_value  '), 'jwt.token_value');
});

test('production vault resolves saved OAuth tokens into a Bearer header without token or ciphertext exposure', async t => {
  const previous = process.env.MCP_TOKEN_VAULT_KEY;
  process.env.MCP_TOKEN_VAULT_KEY = randomBytes(32).toString('base64');
  t.after(() => { if (previous === undefined) delete process.env.MCP_TOKEN_VAULT_KEY; else process.env.MCP_TOKEN_VAULT_KEY = previous; });
  const vault = new TeableCredentialVault();
  const stored = vault.sealMcpToken('actual-controlled-vault-token', 'test-connection', newMcp.endpoint);
  assert(!JSON.stringify(stored).includes('actual-controlled-vault-token'));
  assert.deepEqual(await vault.resolve(stored), { headers: { Authorization: 'Bearer actual-controlled-vault-token' }, secretValues: ['actual-controlled-vault-token'] });
});
