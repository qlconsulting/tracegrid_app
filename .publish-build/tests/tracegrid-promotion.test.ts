import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promoteMissionIntelligence } from '../lib/tracegrid/conductor/promotion';
import type { EvidenceGovernance } from '../lib/tracegrid/source-governance';

const governance = (claim: string, evidenceId: string, overrides: Partial<EvidenceGovernance> = {}): EvidenceGovernance => ({
  claim, sourceWeight: 'Moderate', weightingRationale: 'The collected source states this claim directly.', evidenceStatus: 'Validated', independenceStatus: 'Unknown', validationStatus: 'Validated', confidenceContribution: 'Slightly Increases', contradictionStatus: overrides.contradictionStatus, ...overrides,
});
const evidence = (id: string, text: string) => ({ id, text, sourceUrl: 'https://example.test/report', invocationId: `inv-${id}`, agentId: 'a7', taskId: `task-${id}` });

test('later validation replaces a published claim and keeps the superseded record', () => {
  const first = promoteMissionIntelligence({
    findings: [{ evidenceId: 'e1', quote: 'The program launches in March.', governance: governance('The program launches in March.', 'e1') }],
    evidence: [evidence('e1', 'The program launches in March. https://example.test/report')],
    features: ['signals'],
    generatedAt: '2026-09-24T20:00:00.000Z',
  });
  assert.match(first.summary, /March/);
  const corrected = promoteMissionIntelligence({
    result: { ...first, sections: [{ feature: 'signals', title: 'Signals', content: 'The program launches in March.', evidenceIds: ['e1'] }] },
    findings: [
      { evidenceId: 'e1', quote: 'The program launches in March.', governance: governance('The program launches in March.', 'e1') },
      { evidenceId: 'e2', quote: 'The program launches in June.', governance: governance('The program launches in June.', 'e2', { contradictionStatus: 'Contradicts evidence e1.' }) },
    ],
    evidence: [evidence('e1', 'The program launches in March. https://example.test/report'), evidence('e2', 'The program launches in June. https://example.test/report')],
    features: ['signals'],
    generatedAt: '2026-09-24T20:05:00.000Z',
  });
  assert.equal(corrected.evidence.find(item => item.id === 'e1')?.governance?.evidenceStatus, 'Superseded');
  assert.doesNotMatch(corrected.summary, /March/);
  assert.match(corrected.summary, /June/);
  assert.equal(corrected.sections[0].content.includes('March'), false);
  assert.deepEqual(corrected.sections[0].evidenceIds, ['e2']);
  assert.equal(corrected.qa.status, 'needs-review');
  assert(corrected.gaps.some(gap => gap.includes('e1')));
});
