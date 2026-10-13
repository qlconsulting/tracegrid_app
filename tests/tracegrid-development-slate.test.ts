import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEVELOPMENT_BLANK_SLATE, developmentBlankSlateActive } from '../lib/tracegrid/governance/development-slate';
import { clearMissionHistory } from '../lib/tracegrid/runtime/development-mission-history';
import { initialWorkspace, type RuntimeState } from '../lib/tracegrid/runtime/persistence-types';

test('the development blank slate is on for the app and off when NODE_ENV is unset', () => {
  assert.equal(DEVELOPMENT_BLANK_SLATE, true);
  const previous = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  assert.equal(developmentBlankSlateActive(), false);
  process.env.NODE_ENV = 'development';
  assert.equal(developmentBlankSlateActive(), true);
  process.env.NODE_ENV = 'production';
  assert.equal(developmentBlankSlateActive(), true);
  if (previous === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previous;
});

test('clearing mission history keeps intake, connections, and agent configuration', () => {
  const state = {
    format: 1,
    connections: [{ id: 'connection' }],
    tools: [{ id: 'tool' }],
    grants: [],
    agents: [{ id: 'a3', name: 'Browser Collector', role: 'collector', enabled: true, missionIds: ['mission-1'], configuration: { kept: true } }],
    missions: [{ id: 'mission-1', name: 'Ukraine', state: 'active', authorizedSubjects: ['owner'], specification: {} }],
    tasks: [{ id: 'task-1', missionId: 'mission-1', status: 'finished' }, { id: 'retrieval-task', missionId: 'retrieval-1', status: 'finished' }],
    invocations: [{ id: 'invocation-1', missionId: 'mission-1' }, { id: 'retrieval-invocation', missionId: 'retrieval-1' }],
    workspace: { ...structuredClone(initialWorkspace), activeMissionId: 'mission-1', revision: 4 },
    approvedOrigins: ['https://example.test'],
    conductorRuns: [{ run: { id: 'mission-1' } }],
    baseCalls: [{ id: 'base-1', missionId: 'mission-1', status: 'succeeded' }],
    sourceRetrievals: [{ id: 'retrieval-1' }],
    cognitiveRuns: [{ id: 'mission-run', missionId: 'mission-1', status: 'succeeded' }, { id: 'intake-run', missionId: 'intake:draft', status: 'succeeded' }],
    agentHandoffs: [{ id: 'mission-handoff', missionId: 'mission-1' }, { id: 'intake-handoff', missionId: 'intake:draft' }],
    pendingLearning: [{ missionId: 'mission-1', runId: 'mission-run' }, { missionId: 'intake:draft', runId: 'intake-run' }],
    workspaceHistory: [{ id: 'archive', missionId: 'mission-1' }],
    sessionWorkspaces: { previous: { workspace: structuredClone(initialWorkspace), updatedAt: '2026-10-11T00:00:00.000Z' } },
    workspaceAudits: [{ id: 'audit', type: 'mission-finalized', missionId: 'mission-1' }],
    intakeOperations: [{ id: 'intake-op' }],
  } as unknown as RuntimeState;
  clearMissionHistory(state);
  assert.deepEqual(state.conductorRuns, []);
  assert.deepEqual(state.baseCalls, []);
  assert.deepEqual(state.missions, []);
  assert.deepEqual(state.tasks.map(task => task.id), ['retrieval-task']);
  assert.deepEqual(state.invocations.map(item => item.id), ['retrieval-invocation']);
  assert.deepEqual(state.cognitiveRuns?.map(run => run.id), ['intake-run']);
  assert.deepEqual(state.agentHandoffs?.map(item => item.id), ['intake-handoff']);
  assert.deepEqual(state.pendingLearning?.map(entry => entry.missionId), ['intake:draft']);
  assert.deepEqual(state.workspaceHistory, []);
  assert.deepEqual(state.sessionWorkspaces, {});
  assert.deepEqual(state.workspaceAudits, []);
  assert.equal(state.workspace.activeMissionId, null);
  assert.equal(state.workspace.revision, 5);
  assert.deepEqual(state.agents[0].missionIds, []);
  assert.equal(state.agents[0].configuration.kept, true);
  assert.equal(state.connections[0].id, 'connection');
  assert.equal(state.intakeOperations?.[0].id, 'intake-op');
  assert.equal(state.sourceRetrievals?.[0].id, 'retrieval-1');
});
