import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectionSearchDecision, reportsNoCredibleSource } from '../lib/tracegrid/conductor/search-policy';
import { applyExternalSearchDirective, extractTaskText, identifiedSources, isExternalCollector, MISSION_STEP_LIMIT, pageLinks, queuePageLinks, PAGE_LINK_LIMIT, queueSourceReplicas, RESULT_SOURCE_LIMIT, retaskReplica, searchesExternal, searchShouldContinue, SOURCE_REPLICA_LIMIT, EXTERNAL_COLLECTOR_IDS, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';

test('web and social searches queue a replica for each new source and leave other work unchanged', () => {
  assert.equal(searchesExternal(['web']), true);
  assert.equal(searchesExternal(['x']), true);
  assert.equal(searchesExternal(['academic']), true);
  assert.equal(searchesExternal(['us-government']), true);
  assert.equal(searchesExternal(['foreign-media']), true);
  assert.equal(searchesExternal(['telegram']), false);
  // Raised on 2026-10-01 (5734174c) to 512 steps per source for each collector; this assertion had not followed.
  assert.equal(MISSION_STEP_LIMIT, 512 + EXTERNAL_COLLECTOR_IDS.length * 512 * 5);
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

test('a search answered in a real provider shape gives its sources, through MCP or a direct API', () => {
  const rows = [{ title: 'A', url: 'https://example.org/a' }, { title: 'B', url: 'https://example.org/b' }];
  const both = ['https://example.org/a', 'https://example.org/b'];
  // Direct APIs answer with their own result lists.
  assert.deepEqual(identifiedSources({ query: 'program', results: rows }), both);
  assert.deepEqual(identifiedSources({ web: { results: rows } }), both);
  assert.deepEqual(identifiedSources({ webPages: { value: rows } }), both);
  assert.deepEqual(identifiedSources({ organic: [{ link: 'https://example.org/a' }, { link: 'https://example.org/b' }] }), both);
  assert.deepEqual(identifiedSources({ organic_results: [{ link: 'https://example.org/a' }] }), ['https://example.org/a']);
  assert.deepEqual(identifiedSources({ data: { web: rows } }), both);
  assert.deepEqual(identifiedSources({ choices: [], citations: both }), both);
  assert.deepEqual(identifiedSources(rows), both);
  // MCP servers answer with content blocks: JSON text, structured content, resource links or a text listing.
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: JSON.stringify({ results: rows }) }] }), both);
  assert.deepEqual(identifiedSources({ content: [], structuredContent: { results: rows } }), both);
  assert.deepEqual(identifiedSources({ content: [{ type: 'resource_link', uri: 'https://example.org/a', name: 'A' }] }), ['https://example.org/a']);
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: 'Title: A\nURL: https://example.org/a\nDescription: a page.\n\nTitle: B\nURL: https://example.org/b.' }] }), both);
  // A search API's text answer counts; the result's own address does not.
  assert.deepEqual(identifiedSources({ url: 'https://example.org/search', answer: 'See https://example.org/a and https://example.org/search.' }), ['https://example.org/a']);
  // Links inside markdown or HTML link syntax are a page's navigation, not search results.
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: '# Page\n\n[Home](https://example.org/home) <a href="https://example.org/about">About</a>' }] }), []);
  // Private, credential and reserved addresses are dropped, and each source is kept once.
  assert.deepEqual(identifiedSources({ results: [{ url: 'https://127.0.0.1/a' }, { url: 'https://user:pass@example.org/b' }, { url: 'https://evidence.example/c' }, { url: 'https://example.org/a' }, { url: 'https://example.org/a' }] }), ['https://example.org/a']);
  assert.equal(identifiedSources({ results: Array.from({ length: RESULT_SOURCE_LIMIT + 5 }, (_, index) => ({ url: `https://example.org/${index}` })) }).length, RESULT_SOURCE_LIMIT);
  // The Conductor's own lists keep precedence, keep non-address identifiers, and are read inside MCP results too.
  assert.deepEqual(identifiedSources({ signals: ['lead-1', { url: 'https://example.org/a' }], results: rows }), ['lead-1', 'https://example.org/a']);
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: JSON.stringify({ signals: ['https://example.org/a'], continueSearch: true }) }] }), ['https://example.org/a']);
  assert.equal(searchShouldContinue({ content: [{ type: 'text', text: JSON.stringify({ signals: [], continueSearch: true }) }] }), true);
  assert.equal(searchShouldContinue({ continueSearch: true }), true);
  assert.equal(searchShouldContinue({ results: rows }), false);
  // Empty and page-shaped answers give no sources, as before.
  assert.deepEqual(identifiedSources({ signals: [], note: 'No leads.' }), []);
  assert.deepEqual(identifiedSources({ url: 'https://example.org/report', text: 'The report cites https://example.org/other.' }), []);
  assert.deepEqual(identifiedSources('https://example.org/a'), []);
  // A real result queues its replicas the same way the fixture shape does.
  const parent = applyExternalSearchDirective([{ agentId: 'a3', toolId: 'search-mcp', task: 'Search only these mediums: web.', sources: ['web'] as const }])[0];
  const queued = queueSourceReplicas([parent], 0, identifiedSources({ content: [{ type: 'text', text: JSON.stringify({ results: rows }) }] }));
  assert.deepEqual(queued.tasks.filter(task => task.duty === 'extract').map(task => task.sourceRef), both);
});

test('a page fetched through MCP opens the links it cites, resolved against the fetched address', () => {
  const page = 'https://example.org/report';
  const markdown = { content: [{ type: 'text', text: `# Report\n\nSee the [filing](https://example.org/filing), the [note](/note) and ${page}.` }] };
  assert.deepEqual(pageLinks(markdown, page), ['https://example.org/filing', 'https://example.org/note']);
  // Without the fetched address only absolute links can be opened.
  assert.deepEqual(pageLinks(markdown), ['https://example.org/filing', 'https://example.org/report']);
  assert.deepEqual(pageLinks({ content: [], structuredContent: { url: page, links: ['https://example.org/cited', page] } }), ['https://example.org/cited']);
  assert.deepEqual(pageLinks({ content: [{ type: 'text', text: JSON.stringify({ url: page, markdown: 'Read https://example.org/cited.' }) }] }), ['https://example.org/cited']);
  // A result that names its own address keeps it as the page, whatever the task fetched.
  assert.deepEqual(pageLinks({ url: page, text: 'See /relative.' , html: '<a href="/relative">Relative</a>' }, 'https://example.org/other'), ['https://example.org/relative']);
});

test('the result readers stay safe and bounded on hostile or unusual provider output', () => {
  const page = 'https://example.org/report';
  // Repeated link syntax does not make the readers scan the text again for every occurrence.
  for (const hostile of ['](' .repeat(500_000), `](/${'a'.repeat(3000)}`.repeat(300), 'href="'.repeat(200_000), '[' .repeat(1_000_000), `https://example.org/${'.'.repeat(1_000_000)}a`, `URL: https://example.org/${'.'.repeat(1_000_000)}a`]) {
    const started = performance.now();
    pageLinks({ content: [{ type: 'text', text: hostile }] }, page);
    pageLinks({ url: page, text: hostile, markdown: hostile, html: hostile });
    identifiedSources({ content: [{ type: 'text', text: hostile }] });
    assert(performance.now() - started < 5000, `took ${Math.round(performance.now() - started)} ms`);
  }
  // Text that only looks like JSON is still read as text.
  assert.deepEqual(pageLinks({ content: [{ type: 'text', text: '[Skip to content](#main)\n\nSee the [filing](https://example.org/filing).' }] }, page), ['https://example.org/filing']);
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: '[1] Title: A\n[1] URL Source: https://example.org/a' }] }), ['https://example.org/a']);
  // A source list inside an MCP result is provider output: only public addresses pass, at most 200.
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: JSON.stringify({ signals: ['http://169.254.169.254/latest/meta-data/', 'https://user:pw@example.org/', 'javascript:alert(1)', 'lead-1', 'https://example.org/ok'] }) }] }), ['https://example.org/ok']);
  assert.deepEqual(identifiedSources({ content: [], structuredContent: { sourcesFound: [{ url: 'https://localhost/admin' }] } }), []);
  assert.equal(identifiedSources({ content: [], structuredContent: { signals: Array.from({ length: 5000 }, (_, index) => `https://example.org/${index}`) } }).length, RESULT_SOURCE_LIMIT);
  // The Conductor's own list keeps its meaning: an empty or invalid list means no sources, whatever else the result holds.
  assert.deepEqual(identifiedSources({ signals: [], outcome: 'no-credible-source', references: [{ url: 'https://example.org/x' }] }), []);
  assert.deepEqual(identifiedSources({ sourcesFound: 'none', results: [{ url: 'https://example.org/x' }] }), []);
  // An empty result list means no sources; its text is not read instead.
  assert.deepEqual(identifiedSources({ results: [], answer: 'No results. Docs: https://docs.example.org/search' }), []);
  // Script code is not read as markdown, files a page loads are not pages it cites, and a plain result without its own
  // address does not resolve relative links, as before.
  assert.deepEqual(pageLinks({ url: page, html: '<script>e[t](n);a[0](b)</script>' }), []);
  assert.deepEqual(pageLinks({ content: [{ type: 'text', text: '![logo](/static/logo.png) [style](/site.css) [Report](/next)' }] }, page), ['https://example.org/next']);
  assert.deepEqual(pageLinks({ text: 'See [the note](/note).' }, page), []);
  // A page opens at most 25 links that are not already claimed or waiting, so the next page from the same site still
  // reaches links of its own past the navigation they share.
  const navigation = Array.from({ length: 30 }, (_, index) => `https://example.org/nav-${index}`);
  const extract: HandoffTask = { agentId: 'a3', toolId: 'pages', task: extractTaskText(page), sources: ['web'], duty: 'extract', sourceRef: page };
  const first = queuePageLinks([extract], 0, pageLinks({ url: page, links: [...navigation, 'https://example.org/citation-1'] }));
  assert.equal(first.added + first.waiting.length, PAGE_LINK_LIMIT);
  const seen = new Set([...first.opened, ...first.waiting]);
  const second = queuePageLinks(first.tasks, 0, pageLinks({ url: 'https://example.org/other', links: [...navigation, 'https://example.org/citation-2'] }), seen);
  assert.deepEqual([...second.opened, ...second.waiting], ['https://example.org/nav-25', 'https://example.org/nav-26', 'https://example.org/nav-27', 'https://example.org/nav-28', 'https://example.org/nav-29', 'https://example.org/citation-2']);
  assert.equal(pageLinks({ url: page, links: Array.from({ length: 2000 }, (_, index) => `https://example.org/cited-${index}`) }).length, 1000);
  // Files a page loads are not opened, however they are linked.
  assert.deepEqual(pageLinks({ url: page, html: '<link href="/site.css"><link href="/favicon.ico"><a href="/next">Next</a>', markdown: '![logo](https://example.org/logo.png)' }), ['https://example.org/next']);
  // A nested source list counts only when it lists something; otherwise the provider's own list is read.
  assert.deepEqual(identifiedSources({ content: [{ type: 'text', text: JSON.stringify({ sourcesFound: 2, results: [{ url: 'https://example.org/a' }] }) }] }), ['https://example.org/a']);
  assert.deepEqual(identifiedSources({ content: [], structuredContent: { signals: [], results: [{ url: 'https://example.org/a' }] } }), ['https://example.org/a']);
  assert.deepEqual(identifiedSources({ content: [], structuredContent: { signals: [{ id: 7, source: 'https://example.org/a' }] } }), ['https://example.org/a']);
  // A top-level field keeps its old reading even when it is null.
  assert.deepEqual(identifiedSources({ signals: null, results: [{ url: 'https://example.org/a' }] }), []);
  assert.deepEqual(identifiedSources({ signals: null, sourcesFound: ['https://example.org/b'], results: [{ url: 'https://example.org/a' }] }), ['https://example.org/b']);
  // A no-credible-source report is read inside an MCP result too.
  const reported = { content: [{ type: 'text', text: JSON.stringify({ outcome: 'no-credible-source' }) }] };
  assert.equal(reportsNoCredibleSource(reported), true);
  assert.equal(reportsNoCredibleSource({ outcome: 'no-credible-source' }), true);
  assert.equal(reportsNoCredibleSource({ results: [] }), false);
  assert.equal(collectionSearchDecision([], { id: 'e1', invocationId: 'i1', missionId: 'm', taskId: 't', agentId: 'a3', connectionId: 'c', toolId: 'tool', collectedAt: '', digest: 'd', data: reported, validation: 'pending' }), 'no-credible-source');
});
