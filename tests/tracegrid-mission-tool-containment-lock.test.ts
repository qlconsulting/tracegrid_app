import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { AUTHORIZED_EMAIL } from '../lib/tracegrid/access-policy';
import { MISSION_TOOL_CONTAINMENT_NAME, missionToolContainmentViolation } from '../lib/tracegrid/governance/mission-tool-containment';
import type { Identity } from '../lib/tracegrid/runtime/contracts';
import { authorizeTask, taskApprovalDigest } from '../lib/tracegrid/runtime/engine';
import { administrator, taskContext } from './runtime-fixtures';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Frozen hash. See docs/governance/mission-tool-containment-lock.md. Any edit to the governed file changes its SHA-256
// and this test fails. Bumping the hash requires Quintin's exact written approval per the same document.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/governance/mission-tool-containment.ts': '49167b274a58551159f4a5cb122c73ca7613aca34658d3c41bb00efd6933f7f6',
};

test('the mission tool containment rule is frozen', () => {
  for (const [path, expected] of Object.entries(GOVERNED_HASHES)) {
    assert.equal(createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex'), expected, `${path} changed without an approved lock update.`);
  }
});

test('every tool execution passes containment before any approval can apply', () => {
  const engine = readFileSync(join(REPO_ROOT, 'lib/tracegrid/runtime/engine.ts'), 'utf8');
  const authorize = engine.slice(engine.indexOf('export function authorizeTask'), engine.indexOf('export function createAgentRuntime'));
  assert.ok(authorize.includes('missionToolContainmentViolation(identity.role'), 'authorizeTask must apply the containment rule');
  assert.ok(authorize.indexOf('missionToolContainmentViolation(') < authorize.indexOf('writeApproval'), 'no approval may run before containment');
});

test('user missions get only tools whose results render in TraceGrid; administrators are the exception', () => {
  const automation = [
    { remoteName: 'create-monitor', title: 'Create monitor', effect: 'write' as const },
    { remoteName: 'schedule_meeting_bot', effect: 'unknown' as const },
    { remoteName: 'run_workflow', effect: 'unknown' as const },
    { remoteName: 'send_message', effect: 'unknown' as const },
    { remoteName: 'connect_with_person', effect: 'unknown' as const },
    { remoteName: 'campaigns', title: 'Manage outreach campaigns', effect: 'unknown' as const },
    { remoteName: 'save-lead', title: 'Save a lead from a recorded search', effect: 'write' as const },
    { remoteName: 'create_automation', title: 'Create a Teable automation', effect: 'write' as const },
    { providerId: 'rtrvr-mcp', remoteName: 'schedule', effect: 'read' as const },
    { providerId: 'example-mcp', remoteName: 'lookup', description: 'The result is only available in the provider dashboard.', effect: 'read' as const },
  ];
  for (const tool of automation) {
    assert.ok(missionToolContainmentViolation('user', tool), `${tool.remoteName} must be refused for a user mission`);
    assert.ok(missionToolContainmentViolation('worker', tool), `${tool.remoteName} must be refused for an agent worker`);
    assert.equal(missionToolContainmentViolation('administrator', tool), null);
  }
  const rendered = [
    { remoteName: 'list-monitors', effect: 'read' as const },
    { remoteName: 'run_social_research', title: 'Run social research', effect: 'write' as const },
    { remoteName: 'enrich-lead', title: 'Enrich a lead email', effect: 'unknown' as const },
    { remoteName: 'analyze-lead', title: 'Analyze a lead and draft outreach', effect: 'unknown' as const },
    { remoteName: 'generate_thread', effect: 'write' as const },
  ];
  for (const tool of rendered) assert.equal(missionToolContainmentViolation('worker', tool), null, `${tool.remoteName} renders in TraceGrid`);
});

test('an approved automation task is refused for a mission worker and allowed for an administrator', () => {
  const context = taskContext();
  context.tool = { ...context.tool, remoteName: 'create_monitor', title: 'Create monitor', effect: 'write' };
  context.task.writeApproval = { approvedBy: AUTHORIZED_EMAIL, taskDigest: taskApprovalDigest(context.task, context.connection, context.tool) };
  const worker: Identity = { subject: administrator.subject, email: '', role: 'worker', taskId: context.task.id, missionId: context.mission.id };
  assert.throws(() => authorizeTask(context, worker), (error: { code?: string; message?: string }) => error.code === 'permission_denied' && Boolean(error.message?.startsWith(MISSION_TOOL_CONTAINMENT_NAME)));
  assert.doesNotThrow(() => authorizeTask(context, administrator));
  const read = taskContext();
  assert.doesNotThrow(() => authorizeTask(read, { ...worker, taskId: read.task.id, missionId: read.mission.id }));
});

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx|mjs|js)$/.test(name) ? [path] : [];
  });
}

test('no route or library call can create or trigger a Teable automation without an administrator', () => {
  const automationPath = /['"`][^'"`\n]*\/api\/[^'"`\n]*\/(?:automations?|workflows?)\b/;
  const offenders = [...sources(join(REPO_ROOT, 'app')), ...sources(join(REPO_ROOT, 'lib'))]
    .filter(path => automationPath.test(readFileSync(path, 'utf8')) && !readFileSync(path, 'utf8').includes('requireAdministrator('));
  assert.deepEqual(offenders.map(path => path.slice(REPO_ROOT.length + 1)), []);
});
