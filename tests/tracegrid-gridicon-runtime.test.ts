import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import type { ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { validationSchema, verifyCollectedEvidence } from '../lib/tracegrid/conductor/service';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function baseInput(overrides: Partial<ConductorInput> = {}): ConductorInput {
  return {
    features: { evidence: true },
    missionRequest: {
      text: 'evaluate the news',
      axiomEnabled: false,
      searchScope: undefined,
    } as ConductorInput['missionRequest'],
    ...overrides,
  } as ConductorInput;
}

function fixture({
  quote,
  language,
  sourceCategory = 'foreign-media',
  sourceUrl = 'https://www.example.com/story',
}: {
  quote: string;
  language?: string;
  sourceCategory?: string;
  sourceUrl?: string;
}) {
  const evidence: Evidence[] = [
    {
      id: 'ev-1',
      missionId: 'mission-1',
      agentId: 'a3',
      invocationId: 'inv-1',
      toolId: 'rtrvr',
      connectionId: 'conn-1',
      collectedAt: '2026-09-26T00:00:00.000Z',
      digest: 'digest',
      data: {
        body: `${quote} ${sourceUrl}`,
      },
    } as unknown as Evidence,
  ];
  const review = validationSchema.parse({
    passed: true,
    issues: [],
    findings: [
      {
        evidenceId: 'ev-1',
        relevant: true,
        quote,
        sourceUrl,
        sourceCategory,
        publishedAt: null,
        publishedAtQuote: null,
        ...(language ? { language } : {}),
      },
    ],
  });
  return { evidence, review };
}

test('verifyCollectedEvidence attaches a GRIDICON block to English quotations by default', () => {
  const { evidence, review } = fixture({
    quote: 'Officials confirmed the audit found no evidence of misconduct.',
  });
  const [record] = verifyCollectedEvidence(baseInput(), evidence, review) as Array<{
    gridicon?: { language: string; boundary_notice: string; english_regression_certified: true };
  }>;
  assert.ok(record.gridicon, 'English quotation must receive a GRIDICON block');
  assert.equal(record.gridicon.language, 'eng');
  assert.equal(record.gridicon.boundary_notice, GRIDICON_BOUNDARY_NOTICE);
  assert.equal(record.gridicon.english_regression_certified, true);
});

test('verifyCollectedEvidence respects an explicit ISO 639-3 language on the finding', () => {
  const { evidence, review } = fixture({
    quote: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
    language: 'ind',
    sourceUrl: 'https://kompas.example.com/berita',
  });
  const [record] = verifyCollectedEvidence(baseInput(), evidence, review) as Array<{
    gridicon?: { language: string };
  }>;
  assert.ok(record.gridicon);
  assert.equal(record.gridicon.language, 'ind');
});

test('verifyCollectedEvidence never attaches GRIDICON to private-channel sources', () => {
  for (const channel of ['whatsapp', 'signal', 'discord', 'telegram', 'wechat']) {
    const { evidence, review } = fixture({
      quote: 'sensitive private message content',
      sourceCategory: channel,
      sourceUrl: 'https://web.example.com/private-mirror',
    });
    const [record] = verifyCollectedEvidence(baseInput(), evidence, review) as Array<{ gridicon?: unknown }>;
    assert.equal(record.gridicon, undefined, `${channel} must not receive GRIDICON`);
  }
});

test('verifyCollectedEvidence returns an unenriched record when the language is unsupported', () => {
  const { evidence, review } = fixture({
    quote: 'some quotation in an uncovered language',
    language: 'zzz',
  });
  const [record] = verifyCollectedEvidence(baseInput(), evidence, review) as Array<{ gridicon?: unknown }>;
  assert.equal(record.gridicon, undefined);
});

test('validation schema accepts an optional ISO 639-3 language on findings', () => {
  const parsed = validationSchema.parse({
    passed: true,
    issues: [],
    findings: [
      {
        evidenceId: 'ev-lang',
        relevant: true,
        quote: 'some quote',
        sourceUrl: 'https://example.com/x',
        sourceCategory: 'foreign-media',
        publishedAt: null,
        publishedAtQuote: null,
        language: 'ind',
      },
    ],
  });
  assert.equal(parsed.findings[0].language, 'ind');
});

test('EvidenceExplorer imports the GridiconBadge and renders it under the selected record', () => {
  const source = readFileSync(join(REPO_ROOT, 'components/tracegrid/pages/EvidenceExplorer.jsx'), 'utf-8');
  assert.match(source, /import\s*\{\s*GridiconBadge\s*\}\s*from\s*['"]@\/components\/tracegrid\/GridiconBadge['"]/);
  assert.match(source, /<GridiconBadge\s+gridicon=\{selected\.gridicon\}\s*\/>/);
});
