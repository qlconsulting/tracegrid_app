import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { agentCapabilities } from '../lib/tracegrid/agent-contracts';
import {
  GridiconDeliverableError,
  assertGridiconInReport,
  assertGridiconOnEvidence,
  type EvidenceRecord,
} from '../lib/tracegrid/vader/gridicon-deliverables';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function validBlock() {
  return {
    language: 'ind',
    polarity: { neg: 0.5, neu: 0.5, pos: 0, compound: -0.6 },
    framework_category: 'disinformation',
    framework_scores: { neutral: 0, disinformation: 3 },
    confidence: 0.9,
    activated_tokens: ['palsu', 'kabar'],
    cross_cultural_group: { bucket: 'disinformation', peer_languages: ['ind', 'hau', 'swa'] },
    english_regression_certified: true as const,
    boundary_notice: GRIDICON_BOUNDARY_NOTICE,
  };
}

test('agent capability text carries the GRIDICON behavioral rules', () => {
  assert.match(agentCapabilities.a6, /attachGridiconToHandoff/);
  assert.match(agentCapabilities.a6, /private-channel/);
  assert.match(agentCapabilities.a6, /unsupported language/);
  assert.match(agentCapabilities.a9, /cross_cultural_group/);
  assert.match(agentCapabilities.a9, /divergence/);
  assert.match(agentCapabilities.a10, /lexical fingerprint/);
  assert.match(agentCapabilities.a11, /boundary_notice/);
  assert.match(agentCapabilities.a11, /Reject any deliverable/);
  assert.match(agentCapabilities.a11, /aggregates GRIDICON/);
  assert.match(agentCapabilities.a12, /GRIDICON/);
  assert.match(agentCapabilities.a12, /divergence/);
  assert.match(agentCapabilities.a12, /population sentiment/);
});

test('evidence records with a GRIDICON block must carry the paired quotation', () => {
  const good: EvidenceRecord = {
    id: 'ev-1',
    quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
    quotationLanguage: 'ind',
    sourceCategory: 'foreign-media',
    gridicon: validBlock(),
  };
  assert.doesNotThrow(() => assertGridiconOnEvidence(good));

  const missingQuote: EvidenceRecord = { ...good, quotation: '' };
  assert.throws(() => assertGridiconOnEvidence(missingQuote), GridiconDeliverableError);
});

test('evidence records reject a paraphrased or missing boundary_notice', () => {
  const paraphrased: EvidenceRecord = {
    id: 'ev-2',
    quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
    quotationLanguage: 'ind',
    gridicon: { ...validBlock(), boundary_notice: 'GRIDICON is a measurement.' },
  };
  assert.throws(() => assertGridiconOnEvidence(paraphrased), /paraphrased or removed/);

  const dropped: EvidenceRecord = {
    id: 'ev-3',
    quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
    quotationLanguage: 'ind',
    // @ts-expect-error missing on purpose
    gridicon: { ...validBlock(), boundary_notice: undefined },
  };
  assert.throws(() => assertGridiconOnEvidence(dropped), /paraphrased or removed/);
});

test('evidence records reject a private-channel source', () => {
  for (const channel of ['whatsapp', 'signal', 'discord', 'telegram', 'wechat']) {
    const record: EvidenceRecord = {
      id: `ev-${channel}`,
      quotation: 'no matter the content',
      quotationLanguage: 'eng',
      sourceCategory: channel,
      gridicon: validBlock(),
    };
    assert.throws(() => assertGridiconOnEvidence(record), /private-channel/);
  }
});

test('evidence records reject an out-of-bounds compound score', () => {
  const record: EvidenceRecord = {
    id: 'ev-4',
    quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
    quotationLanguage: 'ind',
    gridicon: {
      ...validBlock(),
      polarity: { neg: 0, neu: 0, pos: 1, compound: 1.5 },
    },
  };
  assert.throws(() => assertGridiconOnEvidence(record), /compound out of bounds/);
});

test('formatted report rejects framework_category as a section headline', () => {
  const records: EvidenceRecord[] = [
    { id: 'ev-a', quotation: 'Berita palsu itu sangat berbahaya.', quotationLanguage: 'ind', gridicon: validBlock() },
  ];
  const bad = {
    format: 'Executive Brief' as const,
    sections: [
      { title: 'Disinformation', content: 'Something something.', evidenceIds: ['ev-a'] },
    ],
  };
  assert.throws(() => assertGridiconInReport(bad, records), /framework_category/);

  const goodTitle = {
    format: 'Executive Brief' as const,
    sections: [
      { title: 'Executive Summary', content: 'A GRIDICON-measured passage classified as disinformation.', evidenceIds: ['ev-a'] },
    ],
  };
  assert.doesNotThrow(() => assertGridiconInReport(goodTitle, records));
});

test('formatted report rejects a section that opens with a bare framework_category verdict', () => {
  const records: EvidenceRecord[] = [
    { id: 'ev-b', quotation: 'Berita palsu itu sangat berbahaya.', quotationLanguage: 'ind', gridicon: validBlock() },
  ];
  const bareVerdict = {
    format: 'Executive Brief' as const,
    sections: [
      { title: 'Executive Summary', content: 'Disinformation. The source spread false claims.', evidenceIds: ['ev-b'] },
    ],
  };
  assert.throws(() => assertGridiconInReport(bareVerdict, records), /bare GRIDICON framework_category verdict/);

  const labeled = {
    format: 'Executive Brief' as const,
    sections: [
      { title: 'Executive Summary', content: 'Disinformation via GRIDICON measurement; the source spread false claims.', evidenceIds: ['ev-b'] },
    ],
  };
  assert.doesNotThrow(() => assertGridiconInReport(labeled, records));
});

test('formatted report validation cascades to per-evidence GRIDICON checks', () => {
  const badRecord: EvidenceRecord = {
    id: 'ev-c',
    quotation: '',
    quotationLanguage: 'ind',
    gridicon: validBlock(),
  };
  const report = {
    format: 'Executive Brief' as const,
    sections: [
      { title: 'Executive Summary', content: 'Report body.', evidenceIds: ['ev-c'] },
    ],
  };
  assert.throws(() => assertGridiconInReport(report, [badRecord]), /paired validated quotation/);
});

test('GridiconBadge renders every required governance element', () => {
  const source = readFileSync(join(REPO_ROOT, 'components/tracegrid/GridiconBadge.tsx'), 'utf-8');
  assert.match(source, /boundary_notice/);
  // The badge renders {boundary_notice} directly from the block; do not
  // hardcode a paraphrase.
  assert.match(source, /\{boundary_notice\}/);
  assert.match(source, /gridicon-lock\.md/);
  assert.match(source, /GRIDICON measurement/);
  assert.match(source, /confidence/);
  assert.match(source, /cross_cultural_group/);
  assert.match(source, /Language/);
  // No red/green traffic-light styling for the compound score.
  assert.doesNotMatch(source, /text-red-|bg-red-|text-green-|bg-green-|text-emerald-|bg-emerald-/);
});

test('weekly automation restricts auto-promotion to the lexicon JSON', () => {
  const source = readFileSync(join(REPO_ROOT, 'automation/gridicon-weekly.mjs'), 'utf-8');
  assert.match(source, /Weekly GRIDICON regeneration/);
  assert.match(source, /governance/);
  assert.match(source, /docs\/verification\//);
  assert.match(source, /gridicon-lock\.md/);
  assert.match(source, /auto_promoted/);
  assert.match(source, /AUTO_PROMOTABLE_PATHS/);
  assert.match(source, /boundary_violation/);
  assert.match(source, /refusing to auto-promote/);
  // Every governed file the automation tracks must be listed as a string.
  for (const rel of [
    'src/localization_sandbox/gridicon_production_lexicon.json',
    'lib/tracegrid/vader/gridicon-lexicon.ts',
    'lib/tracegrid/vader/gridicon-score.ts',
    'lib/tracegrid/vader/gridicon-handoff.ts',
    'lib/tracegrid/vader/gridicon-deliverables.ts',
    'components/tracegrid/GridiconBadge.tsx',
    'automation/gridicon-weekly.mjs',
    'docs/governance/gridicon-lock.md',
    'tests/tracegrid-gridicon-behavior.test.ts',
  ]) {
    assert.ok(source.includes(rel), `weekly automation must reference ${rel}`);
  }
  // Only the lexicon JSON is in the auto-promotable set.
  const autoBlock = source.match(/AUTO_PROMOTABLE_PATHS\s*=\s*\[([^\]]*)\]/);
  assert.ok(autoBlock, 'AUTO_PROMOTABLE_PATHS array must be visible');
  const inside = autoBlock![1];
  assert.match(inside, /'src\/localization_sandbox\/gridicon_production_lexicon\.json'/);
  assert.doesNotMatch(inside, /gridicon-lexicon\.ts/);
  assert.doesNotMatch(inside, /gridicon-score\.ts/);
  assert.doesNotMatch(inside, /gridicon-handoff\.ts/);
  assert.doesNotMatch(inside, /gridicon-deliverables\.ts/);
  assert.doesNotMatch(inside, /GridiconBadge\.tsx/);
  assert.doesNotMatch(inside, /gridicon-weekly\.mjs/);
  assert.doesNotMatch(inside, /gridicon-lock\.md/);
  assert.doesNotMatch(inside, /gridicon-behavior\.test\.ts/);
});

test('governance lock document records the weekly automation exception and lists every governed file', () => {
  const doc = readFileSync(join(REPO_ROOT, 'docs/governance/gridicon-lock.md'), 'utf-8');
  assert.match(doc, /Weekly automation exception/i);
  assert.match(doc, /automation\/gridicon-weekly\.mjs/);
  assert.match(doc, /auto-promote/);
  assert.match(doc, /docs\/verification/);
  assert.match(doc, /Auto-promotable set = the lexicon JSON only/);
  assert.match(doc, /AUTO_PROMOTABLE_PATHS/);
  assert.match(doc, /boundary_violation/);
  for (const rel of [
    'src/localization_sandbox/gridicon_production_lexicon.json',
    'lib/tracegrid/vader/gridicon-lexicon.ts',
    'lib/tracegrid/vader/gridicon-score.ts',
    'lib/tracegrid/vader/gridicon-handoff.ts',
    'lib/tracegrid/vader/gridicon-deliverables.ts',
    'components/tracegrid/GridiconBadge.tsx',
    'automation/gridicon-weekly.mjs',
    'docs/governance/gridicon-lock.md',
    'tests/tracegrid-gridicon-behavior.test.ts',
  ]) {
    assert.ok(doc.includes(rel), `governance doc must list ${rel}`);
  }
});

test('governance docs surface GRIDICON behavioural rules', () => {
  const conduit = readFileSync(join(REPO_ROOT, 'docs/governance/agent-execution/v1/source-conduit.md'), 'utf-8');
  assert.match(conduit, /Use GRIDICON as a measurement layer/);
  assert.match(conduit, /never attach for private-channel content/i);
  const conductor = readFileSync(join(REPO_ROOT, 'docs/governance/mission-conductor/v2/mission_conductor_system_prompt.md'), 'utf-8');
  assert.match(conductor, /GRIDICON/);
  assert.match(conductor, /lexical fingerprint/);
  assert.match(conductor, /diverg/i);
  const standing = readFileSync(join(REPO_ROOT, 'docs/combatant-media-standing-instructions.md'), 'utf-8');
  assert.match(standing, /daily combatant-media run does not invoke GRIDICON/);
});
