import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runLeadDispatch, type OneCall } from '../lib/tracegrid/conductor/replica-dispatch';
import { SOURCE_REPLICA_LIMIT, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';

test('a found signal is handed on before the rest of the wave finishes, then that sub-agent is re-dispatched', () => {
  assert.equal(SOURCE_REPLICA_LIMIT, 32);
  const calls: OneCall[] = [
    ...Array.from({ length: 32 }, (_, index) => ({ kind: 'base' as const, name: `rtrvr-scrape-${index}` })),
    { kind: 'mcp', toolId: 'tool-mcp-next' },
    { kind: 'base', name: 'search1-crawl' },
  ];
  const result = runLeadDispatch({
    parent: { agentId: 'a3', toolId: 'rtrvr-mcp', task: 'Search public pages.', sources: ['web'] },
    calls,
    signalsFor: call => call.kind === 'base' && call.name === 'rtrvr-scrape-0' ? ['https://example.org/signal'] : [],
  });
  assert.ok(result.maxInFlight <= 32);
  assert.equal(result.maxInFlight, 32);
  const handoffAt = result.events.findIndex(event => event.type === 'handoff');
  assert.ok(handoffAt > 0);
  const handoff = result.events[handoffAt];
  assert.equal(handoff.signal, 'https://example.org/signal');
  assert.ok(handoff.inFlight > 1);
  assert.equal(result.events.slice(0, handoffAt).every(event => event.type === 'dispatch'), true);
  const redispatch = result.events.slice(handoffAt + 1).find(event => event.type === 'redispatch' && event.replica === handoff.replica);
  assert.ok(redispatch);
  assert.equal(redispatch?.call?.kind === 'base' || redispatch?.call?.kind === 'mcp', true);
  assert.equal(result.events.at(-1)?.type, 'stop');
  const perDispatch = result.events.filter(event => event.type === 'dispatch' || event.type === 'redispatch');
  assert.equal(perDispatch.every(event => event.call && Object.keys(event.call).length === 2), true);
  assert.equal(new Set(perDispatch.map(event => event.replica)).size <= 32, true);
});
