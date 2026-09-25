import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMissionRepository, relevantRepository, type MissionRepositoryRecord } from '../lib/tracegrid/mission-repository';

const prior = (missionId: string, objective: string, sources: string, features: string, gathered: string): MissionRepositoryRecord => ({ missionId, recordedAt: `2026-09-2${missionId.slice(-1)}T00:00:00.000Z`, status: 'completed', objective, sources, features, gathered, gaps: 'No second source.', outcome: 'Partial collection.' });

test('a later mission retrieves the same prior gathered data and does not treat it as the current mission', () => {
  const saved = buildMissionRepository({ missionId: 'mission-9', recordedAt: '2026-09-24T00:00:00.000Z', status: 'completed', objective: 'Assess ferry maintenance in Seattle', sources: ['us-government'], features: ['evidence', 'validation'], evidence: [{ id: 'e1', text: 'The terminal closed for maintenance.' }], gaps: ['No second source.'], outcome: 'One government source.' });
  assert.equal(saved.gathered.includes('e1:'), true);
  assert.equal(saved.gathered.includes('The terminal closed'), true);
  const rows = [saved, prior('mission-1', 'Assess ferry maintenance in Seattle', 'us-government', 'evidence', 'Earlier ferry note.'), prior('mission-2', 'Unrelated market prices', 'web', 'risk', 'Prices moved.')];
  const first = relevantRepository(rows, { missionId: 'mission-9', objective: 'Assess ferry maintenance in Seattle', sources: ['us-government'], features: ['evidence'] });
  const second = relevantRepository(rows, { missionId: 'mission-9', objective: 'Assess ferry maintenance in Seattle', sources: ['us-government'], features: ['evidence'] });
  assert.deepEqual(second.map(row => row.missionId), first.map(row => row.missionId));
  assert.equal(first.some(row => row.missionId === 'mission-9'), false);
  assert.equal(first[0]?.missionId, 'mission-1');
  assert.equal(first.some(row => row.missionId === 'mission-2'), false);
});
