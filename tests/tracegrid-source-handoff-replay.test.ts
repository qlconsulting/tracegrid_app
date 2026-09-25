import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts } from '../lib/tracegrid/agent-contracts';
import { applyExternalSearchDirective, EXTERNAL_SEARCH_DIRECTIVE, identifiedSources, isExternalCollector, queueSourceReplicas, retaskReplica, SEARCH_CONTINUE_LIMIT, searchShouldContinue, SOURCE_REPLICA_LIMIT, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';
import type { SourceId } from '../lib/tracegrid/source-governance';

const externalAgents = agentContracts.filter(agent => isExternalCollector(agent.id));
const internalAgents = agentContracts.filter(agent => agent.sources.length && !isExternalCollector(agent.id));

test('source handoff stays consistent across one hundred thousand missions', { timeout: 120000 }, () => {
  const started = Date.now();
  let failures = 0;
  const samples: string[] = [];
  const note = (message: string) => { failures += 1; if (samples.length < 8) samples.push(message); };
  let externalMissions = 0;
  let internalMissions = 0;
  let replicas = 0;
  let retasks = 0;
  let continuations = 0;
  let duplicateSources = 0;
  let extractsBlocked = 0;
  let disseminated = 0;

  for (let i = 0; i < 100000; i++) {
    const external = i % 4 !== 1;
    const agent = external ? externalAgents[i % externalAgents.length] : internalAgents[i % internalAgents.length];
    const toolId = `tool-${agent.id}-${i % 3}`;
    const sources = agent.sources as SourceId[];
    const parent = applyExternalSearchDirective([{ agentId: agent.id, toolId, task: `Search mission ${i} on the assigned mediums.`, sources }])[0];
    if (external) {
      externalMissions += 1;
      if (parent.duty !== 'search' || !parent.task.includes(EXTERNAL_SEARCH_DIRECTIVE)) note(`${i}: external search was not directed`);
    } else {
      internalMissions += 1;
      if (parent.duty || parent.task.includes(EXTERNAL_SEARCH_DIRECTIVE)) note(`${i}: internal collector was given the external search`);
    }

    let tasks: HandoffTask[] = [parent];
    let continuationsForMission = 0;
    const foundAlready = new Set<string>();
    const pending: string[] = [];
    for (let round = 0; round < SEARCH_CONTINUE_LIMIT + 3; round++) {
      const batchSize = i % 4 === 2 ? 10 : 4;
      const batch = Array.from({ length: batchSize }, (_, index) => index === 0 && i % 6 === 0
        ? { url: `https://source.example/${i}/${round}/${index}` }
        : `https://source.example/${i}/${round}/${index}`);
      if (i % 6 === 0) batch.push(batch[0]);
      const data = { signals: batch, continueSearch: external && i % 4 === 3 };
      const found = identifiedSources(data);
      if (new Set(found).size !== found.length) note(`${i}: duplicate source identities were kept`);
      if (i % 6 === 0 && found.length !== batchSize) note(`${i}: a repeated signal was counted twice`);
      else if (i % 6 === 0) duplicateSources += 1;
      const queued = queueSourceReplicas(tasks, 0, found, foundAlready);
      tasks = queued.tasks;
      const fresh = found.filter(id => !foundAlready.has(id));
      found.forEach(id => foundAlready.add(id));
      const room = Math.max(0, SOURCE_REPLICA_LIMIT - (foundAlready.size - fresh.length));
      const expectAdded = external ? Math.min(fresh.length, room) : 0;
      if (queued.added !== expectAdded) note(`${i}: queued ${queued.added} replicas, expected ${expectAdded}`);
      if (queued.waiting.length !== (external ? fresh.length - expectAdded : 0)) note(`${i}: waiting ${queued.waiting.length}`);
      if (tasks.filter(task => task.duty === 'extract').length > SOURCE_REPLICA_LIMIT) note(`${i}: more than 32 replicas were open`);
      replicas += queued.added;
      pending.push(...queued.waiting);
      const extracts = tasks.filter(task => task.duty === 'extract');
      if (extracts.some(task => task.agentId !== agent.id || task.toolId !== toolId || task.sources.join() !== sources.join() || !task.sourceRef || !task.task.includes(task.sourceRef) || !task.task.includes('applied Axiom Forge specification') || !task.task.includes('Do not search for additional sources'))) note(`${i}: a replica did not keep the parent collector`);
      if (extracts.length && new Set(extracts.map(task => task.sourceRef)).size !== extracts.length) note(`${i}: a source was assigned twice`);
      if (tasks[0]?.duty === 'extract') note(`${i}: the parent search was replaced by an extract`);
      const extractIndex = tasks.findIndex(task => task.duty === 'extract');
      if (extractIndex > 0) {
        const nested = queueSourceReplicas(tasks, extractIndex, ['https://source.example/nested']);
        if (nested.added !== 0) note(`${i}: an extract replica opened another search`);
        else extractsBlocked += 1;
      }
      const again = external && fresh.length > 0 && searchShouldContinue(data) && continuationsForMission < SEARCH_CONTINUE_LIMIT;
      if (!again) break;
      continuationsForMission += 1;
      continuations += 1;
    }
    if (external && i % 4 === 3 && continuationsForMission !== SEARCH_CONTINUE_LIMIT) note(`${i}: search continued ${continuationsForMission} times`);
    if (!external && tasks.length !== 1) note(`${i}: an internal collector queued replicas`);
    const covered = new Set(tasks.filter(task => task.duty === 'extract').map(task => task.sourceRef));
    while (pending.length) {
      const replica = tasks.find(task => task.duty === 'extract' && task.agentId === agent.id);
      if (!replica) { note(`${i}: a finished replica was not available for the next source`); break; }
      const sourceRef = pending.shift()!;
      if (covered.has(sourceRef)) note(`${i}: a source was retasked after it was already owned`);
      Object.assign(replica, retaskReplica(replica, sourceRef));
      covered.add(sourceRef);
      retasks += 1;
    }
    if (external && covered.size !== foundAlready.size) note(`${i}: a found source was never tasked`);
    if (pending.length) note(`${i}: sources remained after replicas finished`);
    const lastExtract = tasks.findLastIndex(task => task.duty === 'extract');
    if (external && lastExtract > 0) {
      const next = tasks[lastExtract + 1];
      if (next?.duty === 'extract' && next.agentId === agent.id) note(`${i}: extracts were not grouped for dissemination`);
      else disseminated += 1;
    }
    const restated = applyExternalSearchDirective(tasks);
    if (restated.some((task, index) => task.duty !== tasks[index].duty || task.toolId !== tasks[index].toolId)) note(`${i}: restating the directive changed a replica`);
  }

  console.log(JSON.stringify({ missions: 100000, externalMissions, internalMissions, replicas, retasks, continuations, duplicateSources, extractsBlocked, disseminated, failures, elapsedMs: Date.now() - started, samples }));
  assert.equal(failures, 0);
  assert.equal(externalMissions + internalMissions, 100000);
  assert.ok(replicas > 100000);
  assert.ok(retasks > 0);
  assert.ok(continuations > 0);
  assert.ok(duplicateSources > 0);
  assert.ok(extractsBlocked > 0);
  assert.ok(disseminated > 0);
  assert.ok(internalMissions > 0);
});
