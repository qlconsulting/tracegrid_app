import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { validationSchema, verifyCollectedEvidence } from '../lib/tracegrid/conductor/service';
import type { Evidence } from '../lib/tracegrid/runtime/contracts';
import { GRIDICON_CONVERGENCE, GRIDICON_COVERED_LANGUAGES, GRIDICON_ENTRIES, GRIDICON_FRAMEWORK_CATEGORIES } from '../lib/tracegrid/vader/gridicon-lexicon';
import { scoreWithGridicon } from '../lib/tracegrid/vader/gridicon-score';
import { attachGridiconToHandoff, GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

// The GRIDICON test matrix from the GRIDLOCK/GRIDICON brief, run against the locked production path without editing it.
// Behaviour the brief says to record is pinned as it is today. Behaviour that needs the owner's approval to change is a
// `todo` test that states the intended result: it is reported, never counted as a failure, and passes once approved.

const score = (text: string, language: string) => {
  const result = scoreWithGridicon(text, language);
  assert.equal(result.valid, true, `${language}: ${text}`);
  return result as Extract<typeof result, { valid: true }>;
};

test('the frozen production lexicon is the converged one: 65 entries in 19 languages, every gate met', () => {
  assert.equal(GRIDICON_ENTRIES.length, 65);
  assert.deepEqual([...GRIDICON_COVERED_LANGUAGES], ['ace', 'amh', 'ban', 'bug', 'est', 'fin', 'hau', 'ibo', 'ind', 'jav', 'kal', 'mhr', 'min', 'sme', 'sun', 'swa', 'tur', 'wol', 'yor']);
  const counts = Object.fromEntries(GRIDICON_COVERED_LANGUAGES.map(language => [language, GRIDICON_ENTRIES.filter(entry => entry.language === language).length]));
  assert.deepEqual(counts, { ace: 1, amh: 3, ban: 4, bug: 1, est: 4, fin: 6, hau: 5, ibo: 2, ind: 5, jav: 6, kal: 1, mhr: 1, min: 1, sme: 7, sun: 3, swa: 5, tur: 4, wol: 3, yor: 3 });
  assert.deepEqual([...GRIDICON_FRAMEWORK_CATEGORIES], ['neutral', 'polarization', 'deception', 'bias', 'misinformation', 'disinformation', 'threat_or_defense']);
  const byCategory = Object.fromEntries(GRIDICON_FRAMEWORK_CATEGORIES.map(category => [category, GRIDICON_ENTRIES.filter(entry => entry.category === category).length]));
  assert.deepEqual(byCategory, { neutral: 49, polarization: 0, deception: 5, bias: 0, misinformation: 3, disinformation: 5, threat_or_defense: 3 });
  assert.equal(GRIDICON_ENTRIES.some(entry => entry.role === 'diminisher'), false, 'the frozen file has no diminisher rows');
  assert.equal(GRIDICON_ENTRIES.find(entry => entry.language === 'jav' && entry.category === 'threat_or_defense')?.token, 'mbebayani');
  const metrics = GRIDICON_CONVERGENCE.final_metrics;
  assert.equal(metrics.english_regression_count, 0);
  assert.equal(metrics.runtime_failures, 0);
  assert.equal(metrics.variance_worst_bucket, 'deception');
  assert.ok(Number(metrics.variance_worst_sigma) < 0.02);
  assert.equal(metrics.coverage_rate, 1);
  assert.equal(metrics.perturbation_oob, 0);
  assert.equal(metrics.perturbation_records, 33);
  assert.equal(GRIDICON_CONVERGENCE.iterations_used, 5);
});

test('an empty quotation or an uncovered language leaves the handoff without a GRIDICON block', () => {
  for (const quotation of ['', '   ', null, undefined]) {
    assert.equal('gridicon' in attachGridiconToHandoff({ quotation, quotationLanguage: 'ind' }), false, String(quotation));
  }
  for (const language of ['zzz', 'IND', 'id', 'en', 'fra', '']) {
    assert.equal('gridicon' in attachGridiconToHandoff({ quotation: 'Kabar palsu itu sangat berbahaya.', quotationLanguage: language }), false, language);
  }
});

// The brief's matrix says "a missing language" leaves no block. The locked enricher reads an absent language as English
// (`quotationLanguage ?? 'eng'`) and leaves out only a language it does not cover, which the test above pins.
test('an absent language is scored as English, as the locked enricher defaults it', () => {
  const block = attachGridiconToHandoff({ quotation: 'The audit found no evidence of misconduct.' }).gridicon;
  assert.equal(block?.language, 'eng');
  assert.equal(attachGridiconToHandoff({ quotation: 'The audit found no evidence of misconduct.', quotationLanguage: null }).gridicon?.language, 'eng');
});

test('English returns VADER polarity, a neutral framework, confidence 0 and no cross-cultural group', () => {
  const result = score('Alleged propaganda spread across the region without evidence.', 'eng');
  assert.equal(result.framework_category, 'neutral');
  assert.equal(result.confidence, 0);
  assert.equal(result.cross_cultural_group, null);
  assert.deepEqual(result.activated_tokens, []);
  for (const key of ['neg', 'neu', 'pos', 'compound'] as const) assert.ok(Number.isFinite(result.polarity[key]));
  const block = attachGridiconToHandoff({ quotation: 'Alleged propaganda spread across the region without evidence.', quotationLanguage: 'eng' }).gridicon!;
  assert.equal(block.boundary_notice, GRIDICON_BOUNDARY_NOTICE);
  assert.equal(block.english_regression_certified, true);
  assert.equal(GRIDICON_BOUNDARY_NOTICE, 'GRIDICON measures an already-validated quotation. It is not evidence, not intent, and not a substitute for a12 or a6 judgment. Compound valence is not truth; framework category is not confidence.');
});

test('each language\'s content token alone wins its category with confidence 1, except where a short negator hides inside it', () => {
  // The brief's known substring hit: Finnish "en" fires inside "valheeseen" and "surullinen".
  const substringHits: Record<string, string[]> = { 'fin valheeseen': ['en'], 'fin surullinen': ['en'] };
  for (const entry of GRIDICON_ENTRIES.filter(item => item.role === 'content')) {
    const result = score(entry.token, entry.language);
    const key = `${entry.language} ${entry.token}`;
    assert.equal(result.framework_category, entry.category, key);
    assert.deepEqual(result.activated_tokens.filter(token => token !== entry.token), substringHits[key] ?? [], key);
    if (!substringHits[key] || entry.category === 'neutral') assert.equal(result.confidence, 1, key);
  }
  assert.equal(score('valheeseen', 'fin').confidence, 0.814815, 'the negator adds 0.5 to neutral beside 2.7 for deception');
});

test('the winning category\'s first content entry names the cross-cultural group, sorted by language', () => {
  assert.deepEqual(score('palsu', 'ind').cross_cultural_group, { bucket: 'disinformation', peer_languages: ['est', 'hau', 'ind', 'swa', 'tur'] });
  assert.deepEqual(score('ẹ̀tàn', 'yor').cross_cultural_group, { bucket: 'deception', peer_languages: ['fin', 'hau', 'sme', 'tur', 'yor'] });
  assert.deepEqual(score('ጉዳት', 'amh').cross_cultural_group, { bucket: 'threat_or_defense', peer_languages: ['amh', 'fin', 'jav'] });
  assert.deepEqual(score('seenu', 'wol').cross_cultural_group, { bucket: 'misinformation', peer_languages: ['amh', 'ban', 'wol'] });
});

test('a booster beside a content token moves compound polarity and creates no bucket by itself', () => {
  assert.notEqual(score('sangat percaya', 'ind').polarity.compound, score('percaya', 'ind').polarity.compound);
  for (const [token, language] of [['sangat', 'ind'], ['banget', 'jav'], ['sosai', 'hau'], ['tamamen', 'tur'], ['erittäin', 'fin']]) {
    assert.equal(score(token, language).cross_cultural_group, null, `${language} ${token}`);
  }
});

test('short negators fire inside unrelated words (recorded, as the brief asks; a fix needs a locked-file change)', () => {
  const recorded: [string, string, string][] = [
    ['labarai', 'hau', 'ba'], ['siasa', 'swa', 'si'], ['ministtar', 'sme', 'in'], ['Suomen', 'fin', 'en'], ['seisukoht', 'est', 'ei'], ['Soraya', 'jav', 'ora'], ['Singaraja', 'ban', 'sing'],
  ];
  for (const [word, language, negator] of recorded) assert.deepEqual(score(word, language).activated_tokens, [negator], `${language} ${word}`);
});

test('scoring is deterministic and never mutates its input', () => {
  const handoff = Object.freeze({ quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.', quotationLanguage: 'ind' });
  const first = attachGridiconToHandoff(handoff);
  assert.deepEqual(attachGridiconToHandoff(handoff), first);
  assert.equal('gridicon' in handoff, false);
  for (const text of ['Berita palsu itu menyesatkan.', 'Labarai na karya ne.', 'Hii ni propaganda tu.']) {
    const language = text.startsWith('Berita') ? 'ind' : text.startsWith('Labarai') ? 'hau' : 'swa';
    const result = score(text, language);
    assert.ok(result.polarity.compound >= -1 && result.polarity.compound <= 1);
    assert.ok(result.confidence >= 0 && result.confidence <= 1);
  }
});

// ── The production attach point ──────────────────────────────────

function verified(quote: string, language: string | undefined, sourceCategory: string, missionText: string) {
  const sourceUrl = 'https://www.example.com/story';
  const evidence = [{ id: 'ev-1', missionId: 'mission-1', agentId: 'a3', invocationId: 'inv-1', toolId: 'rtrvr', connectionId: 'conn-1', collectedAt: '2026-10-03T00:00:00.000Z', digest: 'digest', data: { body: `${quote} ${sourceUrl}` } }] as unknown as Evidence[];
  const review = validationSchema.parse({ passed: true, issues: [], findings: [{ evidenceId: 'ev-1', relevant: true, quote, sourceUrl, sourceCategory, publishedAt: null, publishedAtQuote: null, ...(language ? { language } : {}) }] });
  const input = { features: { evidence: true }, missionRequest: { text: missionText, axiomEnabled: false } } as unknown as ConductorInput;
  return verifyCollectedEvidence(input, evidence, review)[0] as { gridicon?: { language: string; framework_category: string; boundary_notice: string } };
}

test('validated evidence carries a GRIDICON block in the quotation\'s own language, and never for a private channel', () => {
  const english = verified('Officials confirmed the audit found no evidence of misconduct.', undefined, 'us-media', 'Assess the audit misconduct claims.');
  assert.equal(english.gridicon?.language, 'eng');
  assert.equal(english.gridicon?.boundary_notice, GRIDICON_BOUNDARY_NOTICE);
  const indonesian = verified('Kabar palsu itu sangat berbahaya bagi masyarakat.', 'ind', 'foreign-media', 'Track kabar palsu spreading in Jakarta.');
  assert.equal(indonesian.gridicon?.language, 'ind');
  assert.equal(indonesian.gridicon?.framework_category, 'disinformation');
  for (const channel of ['whatsapp', 'signal', 'discord', 'telegram', 'wechat']) {
    assert.equal(verified('The audit found no evidence of misconduct.', undefined, channel, 'Assess the audit misconduct claims.').gridicon, undefined, channel);
  }
  assert.equal(verified('The audit found no evidence of misconduct.', 'zzz', 'us-media', 'Assess the audit misconduct claims.').gridicon, undefined);
});

// ── One scorer, one enricher, one badge ──────────────────────────

// Paths use forward slashes on every platform, so the expected paths below hold on Windows too.
function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap(name => {
    const path = join(directory, name).replace(/\\/g, '/');
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [path] : [];
  });
}

test('there is one scorer, one enricher and one badge: nothing else registers GRIDICON valences or builds a block', () => {
  const files = ['lib', 'components', 'app', 'automation', 'scripts'].filter(existsSync).flatMap(sourceFiles);
  const registering = files.filter(path => /registerLexiconEntries\(/.test(readFileSync(path, 'utf8')) && !path.endsWith('vader/score.ts'));
  assert.deepEqual(registering, ['lib/tracegrid/vader/gridicon-score.ts']);
  const building = files.filter(path => /boundary_notice\s*:/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(building, ['lib/tracegrid/vader/gridicon-handoff.ts']);
  const scoring = files.filter(path => /\bscoreWithGridicon\(/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(scoring.sort(), ['lib/tracegrid/vader/gridicon-handoff.ts', 'lib/tracegrid/vader/gridicon-score.ts']);
  const badges = files.filter(path => /export (function|const) \w*Gridicon\w*Badge/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(badges, ['components/tracegrid/GridiconBadge.tsx']);
});

// ── Known limitations that need the owner's approval to change ───

test('English text keeps VADER\'s own polarity whatever GRIDICON tokens look like names in it', { todo: 'GRIDICON tokens are merged into the shared English VADER lexicon (proposal G-3)' }, () => {
  // A fresh process, so the shared lexicon is read before and after GRIDICON registers its tokens.
  const script = [
    "const load = async path => { const module = await import(path); return module.default ?? module; };",
    "const { polarityScores } = await load('./lib/tracegrid/vader/score.ts');",
    "const text = 'Peter Obi addressed supporters in Lagos.';",
    "const before = polarityScores(text).compound;",
    "await load('./lib/tracegrid/vader/gridicon-score.ts');",
    "console.log(JSON.stringify([before, polarityScores(text).compound]));",
  ].join('\n');
  const run = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', '--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const [before, after] = JSON.parse(run.stdout.trim().split('\n').pop()!) as [number, number];
  assert.equal(after, before, `loading GRIDICON moves English compound for the surname Obi from ${before} to ${after}`);
});

test('a booster intensifies a negative token instead of softening it', { todo: 'boosters are registered as positive valences (proposal G-4)' }, () => {
  assert.ok(score('sangat palsu', 'ind').polarity.compound <= score('palsu', 'ind').polarity.compound);
  assert.ok(score('tamamen yalan', 'tur').polarity.compound <= score('yalan', 'tur').polarity.compound);
});

test('a neutral winner reports its neutral_positive or neutral_negative group', { todo: 'the scorer returns no group for a neutral winner (proposal G-6)' }, () => {
  assert.equal(score('seneng', 'jav').cross_cultural_group?.bucket, 'neutral_positive');
});

test('upper-case Turkish and decomposed Unicode still activate their tokens', { todo: 'activation is a plain lower-case includes (proposal G-5)' }, () => {
  assert.deepEqual(score('YANILTIYOR', 'tur').activated_tokens, ['yanıltıyor']);
  assert.deepEqual(score('ẹ̀tàn'.normalize('NFD'), 'yor').activated_tokens, ['ẹ̀tàn']);
});

test('the mission validator reports each quotation\'s language, so foreign quotations are not scored as English', { todo: 'the validator\'s JSON schema has no language field (proposal G-2)' }, () => {
  const source = readFileSync('lib/tracegrid/conductor/clients.ts', 'utf8');
  const schema = source.slice(source.indexOf('validate:object('), source.indexOf('issues:list', source.indexOf('validate:object(')));
  assert.ok(schema.length > 0, 'the validate stage schema is where it was');
  assert.ok(/\blanguage:/.test(schema), 'the validate stage schema lists no language for a finding');
});

test('a deliverables guard rejects GRIDICON output without its paired quotation or boundary notice', { todo: 'gridicon-deliverables.ts was deleted in 3580f66 (proposal G-1)' }, () => {
  assert.ok(existsSync('lib/tracegrid/vader/gridicon-deliverables.ts'));
});
