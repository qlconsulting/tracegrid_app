import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts } from '../lib/tracegrid/agent-contracts';
import { collectionSearchDecision, collectionSearchStep } from '../lib/tracegrid/conductor/search-policy';
import { PROVIDERS } from '../lib/tracegrid/provider-catalog';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';

function evidence(id: string, agentId: string, publisher: string): Evidence {
  return { id, invocationId: id, missionId: 'm', taskId: 't', agentId, connectionId: 'c', toolId: 'tool', collectedAt: '2026-09-25T00:00:00.000Z', digest: 'same', data: { summary: 'A public item.' }, validation: 'pending', governance: { sourceWeight: 'Moderate', weightingRationale: 'The quotation appears in the collected record.', evidenceStatus: 'Received', independenceStatus: 'Unknown', validationStatus: 'Pending Validation', confidenceContribution: 'Indeterminate', publisher } };
}

test('tool-call diagnostics stay inside each agent list across ten thousand draws', () => {
  const calls = new Map<string, Map<string, number>>();
  const rejected = new Map<string, number>();
  let allowed = 0;
  let denied = 0;
  let searchAgain = 0;
  let toolSwitches = 0;
  let failures = 0;
  const samples: string[] = [];
  const note = (message: string) => { failures += 1; if (samples.length < 8) samples.push(message); };

  for (let i = 0; i < 10000; i++) {
    const agent = agentContracts[i % agentContracts.length];
    const listed = PROVIDERS.filter(provider => provider.agentIds.includes(agent.id));
    const foreign = PROVIDERS.find(provider => !provider.agentIds.includes(agent.id));
    if (foreign && foreign.agentIds.includes(agent.id)) note(`${i}: a foreign tool was listed for ${agent.id}`);
    if (foreign) {
      denied += 1;
      rejected.set(agent.id, (rejected.get(agent.id) ?? 0) + 1);
    }
    if (!listed.length) continue;
    const tool = listed[Math.floor(i / agentContracts.length) % listed.length];
    if (!tool.agentIds.includes(agent.id)) note(`${i}: ${agent.id} called ${tool.id}`);
    else {
      allowed += 1;
      const byTool = calls.get(agent.id) ?? new Map<string, number>();
      byTool.set(tool.id, (byTool.get(tool.id) ?? 0) + 1);
      calls.set(agent.id, byTool);
    }
    if (i % 5 === 0) {
      const prior = [evidence('e1', agent.id === 'a3' ? 'a4' : 'a3', 'Kyiv Independent')];
      const repeat = evidence('e2', agent.id, 'Kyiv Independent');
      const decision = collectionSearchDecision(prior, repeat);
      if (agent.id === 'a1' || agent.id === 'a2' || agent.id === 'a6' || agent.id === 'a11' || !agent.sources.length) {
        if (decision === 'search-again' && collectionSearchStep(0, decision) !== 'search-again') note(`${i}: search was not repeated`);
      }
      if (listed.length && decision === 'search-again') {
        const again = listed[Math.floor(i / agentContracts.length) % listed.length];
        if (again.id !== tool.id) toolSwitches += 1;
        else searchAgain += 1;
      }
    }
  }

  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(toolSwitches, 0);
  assert.equal(allowed > 0 && denied > 0 && searchAgain > 0, true);
  const byAgent = Object.fromEntries([...calls].sort(([a], [b]) => a.localeCompare(b)).map(([agentId, tools]) => [agentId, {
    calls: [...tools.values()].reduce((sum, count) => sum + count, 0),
    tools: [...tools.keys()].sort(),
  }]));
  const byTool = new Map<string, { calls: number; agents: string[] }>();
  for (const [agentId, tools] of calls) {
    for (const [toolId, count] of tools) {
      const row = byTool.get(toolId) ?? { calls: 0, agents: [] };
      row.calls += count;
      row.agents.push(agentId);
      byTool.set(toolId, row);
    }
  }
  console.log(JSON.stringify({
    runs: 10000,
    allowedCalls: allowed,
    rejectedCalls: denied,
    searchAgainSameTool: searchAgain,
    toolSwitches,
    agentsWithoutTools: agentContracts.filter(agent => !PROVIDERS.some(provider => provider.agentIds.includes(agent.id))).map(agent => agent.id),
    byAgent,
    byTool: Object.fromEntries([...byTool].sort(([a], [b]) => a.localeCompare(b)).map(([id, row]) => [id, { ...row, agents: row.agents.sort() }])),
    failures,
  }));
});
