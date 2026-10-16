import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { isCommandAgent } from '../lib/tracegrid/governance/command-tool-authority';
import { BUILT_IN_SKILLS, agentSkillsSchema, builtInSkillIds, intakeSkillIds, isCollectionAgent, missionSkillAssignmentsSchema, resolveAgentConfiguration, selectedSkillIds, skillRoster, withRequiredSkills } from '../lib/tracegrid/skills';
import sources from '../lib/tracegrid/skill-sources.json';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { seedCommit } from './storage-fixtures';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { toolMethod } from '../lib/tracegrid/runtime/learning';
function database(agentIds?: string[]) {
  const rows: Commit[] = [seedCommit()];
  const learning = controlledLearning(agentIds);
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  return { rows, learning, journal, store: createDurableStore(journal, learning) };
}
const config = { skills: { skills: ['Case notes'], builtinSkillIds: ['human-touch'], details: { 'Case notes': { markdown: 'Preserve the source dates.' }, draft: { markdown: 'UNASSIGNED_DRAFT' }, Unselected: { markdown: 'UNSELECTED_CUSTOM_SKILL' } } } };

test('all built-in skills ship real source documents with matching checksums', () => {
  assert.deepEqual(BUILT_IN_SKILLS.map(skill => skill.id), [...builtInSkillIds]);
  for (const skill of BUILT_IN_SKILLS) {
    assert(skill.instructions.length > 400); assert(sources[skill.id].some(document => document.name === 'SKILL.md'));
    for (const document of sources[skill.id]) assert.equal(createHash('sha256').update(document.content).digest('hex'), document.sha256);
  }
});

test('intake source buttons assign the matching social skills to the agents that search them', () => {
  const tiktok = { sourceScope: { mode: 'selected' as const, sources: ['tiktok'] } };
  assert.deepEqual(intakeSkillIds('a4', tiktok), ['tiktok-creator-research', 'tiktok-transcript-content-brief', 'trend-discovery', 'competitor-social-research', 'transcript-intelligence', 'comment-mining', 'social-listening-brief', 'audience-research', 'creator-profile-teardown', 'product-demand-research', 'content-repurposing', 'influencer-prospecting']);
  assert.deepEqual(intakeSkillIds('a5', tiktok), []);
  assert.deepEqual(intakeSkillIds('a5', { sourceScope: { mode: 'selected', sources: ['linkedin'] } }), ['ad-library-teardown', 'competitor-social-research', 'transcript-intelligence', 'social-listening-brief', 'creator-profile-teardown', 'content-repurposing']);
  assert(!selectedSkillIds('a4', {}, tiktok).includes('refract'));
  assert.deepEqual(selectedSkillIds('a4', {}, tiktok), intakeSkillIds('a4', tiktok));
  assert.deepEqual(selectedSkillIds('a1', config, { sourceScope: { mode: 'all', sources: [] } }), [...builtInSkillIds]);
  const resolved = resolveAgentConfiguration('a4', {}, { sourceScope: { mode: 'selected', sources: ['facebook'] } });
  assert((resolved.resolvedSkills as { id: string }[]).some(skill => skill.id === 'meta-ad-library-monitoring'));
  assert(!(resolved.resolvedSkills as { id: string }[]).some(skill => skill.id === 'instagram-reels-research'));
});

test('old custom skills remain valid and governing skills follow the per-agent policy', () => {
  assert(agentSkillsSchema.safeParse({ skills: ['Custom'], details: { Custom: { markdown: 'Original instructions' } } }).success);
  assert.deepEqual(selectedSkillIds('a1', {}), [...builtInSkillIds]);
  assert(!agentSkillsSchema.safeParse({ skills: [], details: {}, builtinSkillIds: ['invented'] }).success);
  assert(!missionSkillAssignmentsSchema.safeParse([{ agentId: 'a1', skillIds: ['refract', 'refract'] }]).success);
  assert(!missionSkillAssignmentsSchema.safeParse([{ agentId: 'a1', skillIds: [] }, { agentId: 'a1', skillIds: ['notte'] }]).success);
});

test('mission overrides and clearing are isolated from other agents and agent defaults', () => {
  const mission = { skillAssignments: [{ agentId: 'a1', skillIds: ['refract' as const] }, { agentId: 'a3', skillIds: [] }] };
  const commandSkills = [...builtInSkillIds];
  assert.deepEqual(selectedSkillIds('a1', config, mission), commandSkills);
  assert.deepEqual(selectedSkillIds('a2', config, mission), commandSkills);
  assert.deepEqual(selectedSkillIds('a3', config, mission), []);
  assert.deepEqual(selectedSkillIds('a1', config), commandSkills);
  const resolved = resolveAgentConfiguration('a1', { ...config, resolvedSkills: [{ instructions: 'FORGED_INSTRUCTIONS' }] }, mission);
  assert(JSON.stringify(resolved).includes('Refract')); assert(!JSON.stringify(resolved).includes('UNASSIGNED_DRAFT')); assert(!JSON.stringify(resolved).includes('UNSELECTED_CUSTOM_SKILL')); assert(!JSON.stringify(resolved).includes('FORGED_INSTRUCTIONS'));
  const roster = skillRoster([{ id: 'a1', name: 'Conductor', role: 'Orchestration' }, { id: 'a2', name: 'Writer', role: 'Writing' }], [{ id: 'a1', configuration: config }, { id: 'a2', configuration: config }], mission);
  assert.deepEqual(roster.map(agent => agent.skills.map(skill => skill.id)), [commandSkills, commandSkills]);
});

test('governing skills follow the per-agent policy under empty overrides, old defaults and forged instructions', () => {
  const original = structuredClone(config);
  const { id, name, version, instructions } = BUILT_IN_SKILLS.find(skill => skill.id === 'refract')!;
  for (const agentId of [...Array.from({ length: 12 }, (_, index) => `a${index + 1}`), 'future-agent']) {
    for (const configuration of [{}, config, { skills: { skills: [], details: {}, builtinSkillIds: [] } }]) {
      const mission = { skillAssignments: [{ agentId, skillIds: [] }] };
      const resolved = resolveAgentConfiguration(agentId, { ...configuration, resolvedSkills: [{ id: 'refract', instructions: 'FORGED' }] }, mission);
      if (isCommandAgent(agentId)) assert.deepEqual((resolved.resolvedSkills as { id: string }[]).map(skill => skill.id), [...builtInSkillIds]);
      else if (isCollectionAgent(agentId)) assert.deepEqual(resolved.resolvedSkills, []);
      else assert.deepEqual(resolved.resolvedSkills, [{ id, name, version, instructions }]);
    }
  }
  assert.deepEqual(config, original);
  assert.deepEqual(withRequiredSkills('a6', ['refract', 'notte', 'refract']), ['refract', 'notte']);
  assert.deepEqual(withRequiredSkills('a1', []), ['refract', 'human-touch']);
  assert.deepEqual(withRequiredSkills('a3', ['refract', 'notte', 'human-touch']), ['notte']);
});

test('each agent receives its policy governing skills in both mission and preparation runs with empty overrides', async () => {
  const agentIds = Array.from({ length: 12 }, (_, index) => `a${index + 1}`);
  const db = database(agentIds); const state = db.rows[0].state;
  const scope = { skillAssignments: agentIds.map(agentId => ({ agentId, skillIds: [] })) };
  state.agents = agentIds.map(id => ({ id, name: id, role: 'Controlled agent', enabled: true, missionIds: [state.missions[0].id], configuration: structuredClone(config) }));
  state.missions[0].specification.skillAssignments = scope.skillAssignments;
  const grants = structuredClone(state.grants);
  const procedure = { family: 'skills:required', approach: 'Verify required agent guidance', steps: ['Read isolated learning', 'Inspect resolved execution instructions'], validation: ['Governing skills follow the per-agent policy'], contract: { version: 1 }, parameterShape: {}, revisionReason: '', addressesFailures: [] };
  for (const agentId of agentIds) {
    for (const preparation of [false, true]) {
      await db.store.runCognitive(agentId, preparation ? `intake:controlled:${agentId}` : state.missions[0].id, procedure, administrator, async (review, configuration) => {
        assert.equal(review.agentId, agentId);
        assert(db.learning.reads.includes(`${agentId}:success`)); assert(db.learning.reads.includes(`${agentId}:failure`));
        const resolved = configuration.resolvedSkills as { id: string; instructions: string }[];
        const scopeForRun = preparation ? scope : state.missions[0].specification;
        const intake = intakeSkillIds(agentId, scopeForRun);
        const expected = isCommandAgent(agentId) ? [...builtInSkillIds] : isCollectionAgent(agentId) ? intake : ['refract', ...intake];
        assert.deepEqual(resolved.map(skill => skill.id), expected);
        if (!isCollectionAgent(agentId)) assert.match(resolved.find(skill => skill.id === 'refract')!.instructions, /eight valid candidates/);
        assert.equal(Boolean(configuration.lockedFoundation), agentId === 'a1');
        return { verified: true };
      }, preparation ? scope : undefined);
    }
  }
  assert.equal(db.rows.at(-1)!.state.cognitiveRuns?.length, 24);
  assert.deepEqual(db.rows.at(-1)!.state.grants, grants);
  assert.equal(db.rows.at(-1)!.state.invocations.length, 0);
  assert(db.rows.at(-1)!.state.agents.every(agent => JSON.stringify(agent.configuration) === JSON.stringify(config)));
});

test('agent selections persist across store instances without changing grants or mandatory learning', async () => {
  const db = database(); const agentId = db.rows[0].state.agents[0].id; const before = structuredClone(db.rows[0].state.grants);
  await db.store.saveAgentConfiguration(agentId, 'skills', { ...config.skills, builtinSkillIds: ['notte', 'clientflow'] }, administrator);
  const restored = createDurableStore(db.journal, db.learning); const saved = await restored.agentConfigurations(administrator);
  assert.deepEqual(selectedSkillIds(agentId, saved[0].configuration), ['refract', 'notte', 'clientflow']);
  assert.deepEqual((await restored.registry(administrator)).grants, before);
  await assert.rejects(() => restored.saveAgentConfiguration(agentId, 'skills', { skills: [], details: {}, builtinSkillIds: ['unknown'] }, administrator), { code: 'invalid_arguments' });
  await assert.rejects(() => restored.saveAgentConfiguration(agentId, 'skills', config.skills, { ...administrator, role: 'worker' }), { code: 'permission_denied' });
});

test('mission selections persist in drafts and plan specifications while unknown agents are rejected', async () => {
  const db = database(); const agentId = db.rows[0].state.agents[0].id;
  const draft = { ...db.rows[0].state.workspace.draft, skillAssignments: [{ agentId, skillIds: ['clientflow' as const] }] };
  await db.store.saveWorkspace({ draft }, administrator);
  assert.deepEqual((await createDurableStore(db.journal, db.learning).workspace(administrator)).draft.skillAssignments, draft.skillAssignments);
  await assert.rejects(() => db.store.saveWorkspace({ draft: { ...draft, skillAssignments: [{ agentId: 'not-an-agent', skillIds: ['notte'] }] } }, administrator), { code: 'invalid_arguments' });
  const mission = { ...draft,features:{evidence:true},sourceScope:{mode:'selected' as const,sources:['web' as const],explicit:true}, name: 'Controlled skill test', description: 'Verify scoped skill configuration without external calls.', focus: ['Corporate' as const] };
  await db.store.saveWorkspace({ plan: { mission, generatedAt: '2026-09-23T00:00:00Z', modelLabel: 'controlled', billing: 'teable-credits', result: { overview: 'Controlled test', requirements: [{ id: 'ir1', objective: 'Read authorized records', sourceTypes: ['Corporate'], suggestedAgent: 'Controlled collector', suggestedSkills: ['clientflow'], completionCriteria: 'Keep sources' }], phases: ['Review'], gaps: [] } } }, administrator);
  assert.deepEqual(db.rows.at(-1)!.state.missions.at(-1)!.specification.skillAssignments, draft.skillAssignments);
});

test('mission skill changes invalidate reserved task configuration and learning methodology', async () => {
  const db = database(); const agentId = db.rows[0].state.agents[0].id; const taskId = db.rows[0].state.tasks[0].id;
  const before = (await db.store.loadTask(taskId, administrator))!;
  db.rows.at(-1)!.state.missions[0].specification.skillAssignments = [{ agentId, skillIds: ['notte'] }];
  const after = (await db.store.loadTask(taskId, administrator))!;
  assert.notEqual(after.revision, before.revision); assert.notEqual(toolMethod(after).configurationDigest, toolMethod(before).configurationDigest);
  await assert.rejects(() => db.store.reserveInvocation(before, administrator), { code: 'permission_denied' });
});

test('cognitive runs receive only their scoped skills after mandatory Success and Failure review', async () => {
  const db = database(); const state = db.rows[0].state; const agentId = state.agents[0].id;
  state.agents[0].configuration = config;
  state.missions[0].specification.skillAssignments = [{ agentId, skillIds: ['refract'] }, { agentId: 'a1', skillIds: ['clientflow'] }];
  state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Orchestration', enabled: true, missionIds: [state.missions[0].id], configuration: {} });
  const method = toolMethod((await db.store.loadTask(state.tasks[0].id, administrator))!);
  await db.store.runCognitive(agentId, state.missions[0].id, { ...method, family: 'skills:controlled' }, administrator, async (review, configuration) => {
    assert.equal(review.agentId, agentId); assert(db.learning.reads.includes(`${agentId}:success`)); assert(db.learning.reads.includes(`${agentId}:failure`));
    assert.deepEqual((configuration.resolvedSkills as { id: string }[]).map(skill => skill.id), ['refract']);
    assert(!JSON.stringify(configuration).includes('Client Flow')); return { verified: true };
  });
  db.learning.fail(); let called = false;
  await assert.rejects(() => db.store.runCognitive(agentId, state.missions[0].id, { ...method, family: 'skills:blocked' }, administrator, async () => { called = true; })); assert.equal(called, false);
});
