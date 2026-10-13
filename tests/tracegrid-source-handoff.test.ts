import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyExternalSearchDirective, extractTaskText, identifiedSources, isExternalCollector, MISSION_STEP_LIMIT, pageLinks, queuePageLinks, queueSourceReplicas, retaskReplica, searchesExternal, SOURCE_REPLICA_LIMIT, EXTERNAL_COLLECTOR_IDS, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';

test('web and social searches queue a replica for each new source and leave other work unchanged', () => {
  assert.equal(searchesExternal(['web']), true);
  assert.equal(searchesExternal(['x']), true);
  assert.equal(searchesExternal(['academic']), true);
  assert.equal(searchesExternal(['us-government']), true);
  assert.equal(searchesExternal(['foreign-media']), true);
  assert.equal(searchesExternal(['whatsapp']), false);
  assert.equal(MISSION_STEP_LIMIT, 512 + EXTERNAL_COLLECTOR_IDS.length * 1024);
  assert.equal(isExternalCollector('a6'), false);
  const parent = applyExternalSearchDirective([{ agentId: 'a3', toolId: 'rtrvr-mcp', task: 'Search only these mediums: web.', sources: ['web'] as const }])[0];
  assert.equal(parent.duty, 'search');
  assert.match(parent.task, /search only for sources and signals/);
  const found = identifiedSources({ signals: ['https://example.org/a', { url: 'https://example.org/b' }, 'https://example.org/a'] });
  const queued = queueSourceReplicas([parent], 0, found);
  assert.equal(queued.added, 2);
  assert.equal(queued.tasks[1].duty, 'extract');
  assert.equal(queued.tasks[1].agentId, 'a3');
  assert.equal(queued.tasks[1].toolId, 'rtrvr-mcp');
  assert.equal(queued.tasks[1].sourceRef, 'https://example.org/a');
  assert.match(queued.tasks[1].task, /applied Axiom Forge specification/);
  const again = queueSourceReplicas(queued.tasks, 0, found);
  assert.equal(again.added, 0);
  const claimed = queueSourceReplicas([parent], 0, found, new Set(['https://example.org/a']));
  assert.equal(claimed.added, 1);
  assert.equal(claimed.tasks[1].sourceRef, 'https://example.org/b');
  const shared = queueSourceReplicas([
    { ...parent, duty: 'extract', sourceRef: 'https://example.org/a', task: 'Own only this source: https://example.org/a.' },
    { agentId: 'a4', toolId: 'social', task: 'Search only these mediums: x.', sources: ['x'] },
  ], 1, found);
  assert.equal(shared.added, 1);
  assert.equal(shared.tasks.at(-1)?.sourceRef, 'https://example.org/b');
  const support = queueSourceReplicas([{ agentId: 'a8', toolId: 'extract', task: 'Extract the reported academic page for the collector.', sources: ['web'] }], 0, found);
  assert.equal(support.added, 0);
  const academic = queueSourceReplicas([{ agentId: 'a7', toolId: 'paper', task: 'Search academic records for the named report.', sources: ['academic'] }], 0, found);
  assert.equal(academic.added, 2);
  assert.equal(academic.tasks[1].sourceRef, 'https://example.org/a');
  const pooled = queueSourceReplicas([parent], 0, Array.from({ length: SOURCE_REPLICA_LIMIT + 2 }, (_, index) => `https://example.org/${index}`));
  assert.equal(pooled.added, SOURCE_REPLICA_LIMIT);
  assert.deepEqual(pooled.waiting, ['https://example.org/32', 'https://example.org/33']);
  const finished = pooled.tasks.find(task => task.duty === 'extract')!;
  const againAssigned = retaskReplica(finished, pooled.waiting[0]);
  assert.equal(againAssigned.agentId, finished.agentId);
  assert.equal(againAssigned.toolId, finished.toolId);
  assert.equal(againAssigned.sourceRef, 'https://example.org/32');
  assert.match(againAssigned.task, /next source still waiting/);
  const second: HandoffTask = { agentId: 'a4', toolId: 'social', task: 'Search only these mediums: x.', sources: ['x'] };
  const alongside = queueSourceReplicas([...pooled.tasks, second], pooled.tasks.length, Array.from({ length: 10 }, (_, index) => `https://example.org/social/${index}`));
  assert.equal(alongside.added, 10);
  assert.equal(alongside.tasks.filter(task => task.agentId === 'a4' && task.duty === 'extract').length, 10);
  assert.equal(alongside.tasks.filter(task => task.agentId === 'a3' && task.duty === 'extract').length, SOURCE_REPLICA_LIMIT);
});

test('a collected page opens every public link once and captures that page', () => {
  const page = 'https://example.org/page';
  const links = pageLinks({
    url: page,
    text: `Harbor Ledger filing. See also https://example.org/page and https://evidence.example.org/filing.`,
    html: '<a href="/relative-note">Note</a><a href="https://evidence.example/reserved">Reserved</a>',
    links: ['https://example.org/cited', { url: 'http://example.org/clear' }, { href: 'https://user:pass@example.org/secret' }, 'https://127.0.0.1/local', page],
  });
  assert.deepEqual(links, ['https://example.org/cited', 'https://evidence.example.org/filing', 'https://example.org/relative-note']);
  const parent: HandoffTask = { agentId: 'a3', toolId: 'pages', task: extractTaskText(page), sources: ['web'], duty: 'extract', sourceRef: page };
  const queued = queuePageLinks([parent], 0, links);
  assert.equal(queued.added, 3);
  assert.match(queued.tasks[1].task, /Do not open links found on this page/);
  assert.match(queued.tasks[1].task, /Do not search for additional sources/);
  assert.equal(queuePageLinks([{ ...parent, duty: 'search' }], 0, links).added, 0);
  const full = [parent, ...Array.from({ length: SOURCE_REPLICA_LIMIT - 1 }, (_, index) => ({ ...parent, sourceRef: `https://example.org/open-${index}`, task: extractTaskText(`https://example.org/open-${index}`) }))];
  const waiting = queuePageLinks(full, 0, ['https://example.org/wait-a', 'https://example.org/wait-b']);
  assert.equal(waiting.added, 0);
  assert.deepEqual(waiting.waiting, ['https://example.org/wait-a', 'https://example.org/wait-b']);
  const next = retaskReplica(parent, waiting.waiting[0], true);
  assert.match(next.task, /Do not open links found on this page/);
  assert.equal(next.sourceRef, 'https://example.org/wait-a');
});
