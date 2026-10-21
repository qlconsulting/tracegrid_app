import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tailorAgent } from '../lib/tracegrid/agent-contracts';
import { referenceCountryCommand } from '../lib/tracegrid/command-source-catalog';
import { allAutomationRuns, automationAgentIds, automationMissionBounds, automationTables, missionAutomationTailoring, tailorAutomationRun } from '../lib/tracegrid/automation-tailoring';

const emptyInput = { features: { recommendations: false, export: false, evidence: false, discovery: false, visual: false, signals: false, attribution: false, validation: false, reliability: false, regional: false, bias: false, temporal: false, risk: false, polarization: false }, missionRequest: { text: 'Assess China narrative coverage.', axiomEnabled: false } };

test('every country is tailored on every automation table', () => {
  const runs = allAutomationRuns();
  const countries = [...referenceCountryCommand.keys()];
  assert.equal(runs.length, countries.length * automationTables.length);
  for (const country of countries) for (const table of automationTables) {
    const run = tailorAutomationRun(country, table);
    assert.ok(run);
    assert.deepEqual(run.agents.map(agent => agent.agentId), [...automationAgentIds]);
    assert.equal(run.agents.some(agent => agent.agentId === 'a1'), false);
    for (const agent of run.agents) {
      assert.ok(agent.expertise.includes(`${country} country expert`));
      assert.ok(agent.expertise.includes('strategic intelligence'));
      assert.deepEqual(agent.sources, tailorAgent(agent.agentId, { sources: [], focus: [], features: [], confidence: null, deliverable: null }).sources);
      assert.match(agent.axiom, /Axiom Forge/);
    }
  }
  const china = tailorAutomationRun('China', 'country-pmesii');
  assert.match(china!.agents.find(agent => agent.agentId === 'a3')!.task, /China/);
  assert.match(china!.mission, /Automation table: country-pmesii/);
  assert.match(tailorAutomationRun('China', 'combatant-media')!.agents[0].task, /advertising account/);
  assert.equal(missionAutomationTailoring('Assess China narrative coverage.'), null);
  assert.equal(missionAutomationTailoring(china!.mission)?.country, 'China');
  assert.deepEqual(automationMissionBounds({ ...emptyInput, missionRequest: { ...emptyInput.missionRequest, text: china!.mission } }).posture, ['China country expert', 'strategic intelligence']);
  assert.equal(automationMissionBounds(emptyInput).posture, undefined);
});

test('scheduled automations prepare country proposals without submitting missions', () => {
  for (const file of ['command-source-reference-weekly.mjs', 'country-pmesii-weekly.mjs']) {
    const code = readFileSync(new URL(`../automation/${file}`, import.meta.url), 'utf8');
    assert.equal(/rival|RIVAL|monitor/i.test(code), false);
    assert.match(code, /Automation table:/);
    assert.match(code, /country expert/);
    assert.match(code, /a3/);
    assert.doesNotMatch(code, /\/api\/(missions|conductor)|\/api\/agents\/specifications/);
  }
  const daily = readFileSync(new URL('../automation/combatant-media-daily.mjs', import.meta.url), 'utf8');
  assert.match(daily, /Automation table: combatant-media/);
  assert.match(daily, /country expert/);
  assert.match(daily, /advertising account/);
});
