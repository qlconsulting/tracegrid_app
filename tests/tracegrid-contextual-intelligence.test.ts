import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CIL_ANALYTIC_AGENTS, CIL_RULE, cilNeedsDeliverableDoctrine, cilReviewNotice, cilReviewStage } from '../lib/tracegrid/contextual-intelligence-policy';
import { agencyVariantFor, doctrinalReferenceRow, formatStandardRow, selectDeliverableDoctrine } from '../lib/tracegrid/intelligence/deliverable-doctrine-select';

test('the Contextual Intelligence Layer is reviewed by the Mission Conductor before execution, before sign-off and before messaging a human; the analytic agents hold it as their primary reference; nobody else is given it', () => {
  assert.equal(cilReviewStage('plan', 'a1'), 'before-execution');
  assert.equal(cilReviewStage('tailor-specification', 'a1'), 'before-execution');
  assert.equal(cilReviewStage('report', 'a1'), 'before-sign-off');
  assert.equal(cilReviewStage('plan-review', 'a1'), 'messaging');
  assert.equal(cilReviewStage('analyze', 'a1'), null, 'the Conductor does not analyze');
  assert.deepEqual(CIL_ANALYTIC_AGENTS, ['a9', 'a10', 'a12'], 'local context, technical analysis and sentiment analysis');
  for (const agent of CIL_ANALYTIC_AGENTS) { assert.equal(cilReviewStage('analyze', agent), 'analysis', agent); assert.equal(cilReviewStage('plan', agent), null, agent); }
  assert.equal(cilReviewStage('consolidate', 'a11'), 'packaging');
  assert.equal(cilReviewStage('qa', 'a11'), 'packaging');
  for (const agent of ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']) for (const phase of ['plan', 'analyze', 'arguments', 'validate', 'consolidate', 'report']) assert.equal(cilReviewStage(phase, agent), null, `${agent} at ${phase}`);
  assert.deepEqual(['before-execution', 'analysis', 'packaging', 'before-sign-off', 'messaging'].map(review => cilNeedsDeliverableDoctrine(review as never)), [true, false, true, true, false]);
  assert.match(cilReviewNotice('before-sign-off', '2026-10-16T00:00:00.000Z'), /^TraceGrid Contextual Intelligence Layer \(the TraceGrid Teable base, read through the Teable API\) reviewed before this product is signed off \(read 2026-10-16T00:00:00\.000Z\)\.$/);
  assert.match(CIL_RULE, /context, not evidence/); assert.match(CIL_RULE, /verify the stated data through that link/); assert.match(CIL_RULE, /cite the link rather than the table/);
});

test('the Conductor clients reach data only through the base: no provider or scraper client is imported into the model-call module', () => {
  const source = readFileSync(new URL('../lib/tracegrid/conductor/clients.ts', import.meta.url), 'utf8');
  const imports = [...source.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map(match => match[1]);
  assert.ok(imports.includes('../contextual-intelligence'), 'the layer is wired into the model call');
  assert.ok(imports.includes('../contextual-intelligence-policy'), 'the rule in the system prompt is the policy module\'s');
  for (const forbidden of [/people-business/, /scrapecreators/, /scrape-creators/, /tubeon/, /altgen/, /localtry/, /leadocean/, /source-retrieval/, /provider-catalog/, /mcp-/]) assert.ok(!imports.some(path => forbidden.test(path)), `clients.ts imports ${forbidden}`);
  assert.match(source, /When contextualIntelligence is present: \$\{CIL_RULE\}/, 'the system prompt carries the rule verbatim');
  assert.match(source, /\.\.\.contextualIntelligenceContext,/, 'the payload carries the layer');
});

const standards = [
  { Format: 'Information Paper', 'Agency variant': 'Army', 'Ref IDs': 'AR-25-50, ICD-203', 'What the reference supplies': 'Structure', 'Selection rule': 'Army staff' },
  { Format: 'Information Paper', 'Agency variant': 'OSD', 'Ref IDs': 'DODM-5110', 'What the reference supplies': 'Structure', 'Selection rule': 'fallback' },
  { Format: 'Information Paper', 'Agency variant': 'Joint', 'Ref IDs': 'CJCSM-5120', 'What the reference supplies': 'Structure', 'Selection rule': 'fallback' },
  { Format: 'Information Paper', 'Agency variant': 'IC', 'Ref IDs': ['ICD-203', 'ICD-206'], 'What the reference supplies': 'Analytic standards', 'Selection rule': 'always' },
  { Format: 'Briefing', 'Agency variant': 'DAF', 'Ref IDs': 'AFH-33-337', 'What the reference supplies': 'Structure', 'Selection rule': 'DAF' },
  { Format: '', 'Agency variant': 'Army', 'Ref IDs': 'x' },
].flatMap(fields => { const row = formatStandardRow(fields); return row ? [row] : []; });
const references = [
  { 'Ref ID': 'AR-25-50', Agency: 'Army', 'Publication number': 'AR 25-50', Title: 'Preparing and Managing Correspondence', 'Edition/date': '2020', 'Direct PDF URL': 'https://armypubs.army.mil/ar25-50.pdf', 'Landing URL': 'https://armypubs.army.mil/', Mirror: 'N', Status: 'current' },
  { 'Ref ID': 'DODM-5110', Agency: 'OSD', 'Publication number': 'DoDM 5110.04', Title: 'Manual for Written Material', 'Direct PDF URL': 'https://www.esd.whs.mil/5110.pdf', 'Landing URL': 'https://www.esd.whs.mil/', Status: 'current' },
  { 'Ref ID': 'CJCSM-5120', Agency: 'Joint', 'Publication number': 'CJCSM 5120.01', Title: 'Joint Doctrine Development Process', 'Direct PDF URL': 'https://www.jcs.mil/5120.pdf', Status: 'superseded' },
  { 'Ref ID': 'ICD-203', Agency: 'IC', 'Publication number': 'ICD 203', Title: 'Analytic Standards', 'Direct PDF URL': 'https://www.dni.gov/icd203.pdf', Status: 'current' },
  { 'Ref ID': 'ICD-206', Agency: 'IC', 'Publication number': 'ICD 206', Title: 'Sourcing Requirements', 'Direct PDF URL': 'https://www.dni.gov/icd206.pdf', Status: 'current' },
  { 'Ref ID': 'ICD-208', Agency: 'IC', 'Publication number': 'ICD 208', Title: 'Maximizing the Utility of Analytic Products', 'Direct PDF URL': 'https://www.dni.gov/icd208.pdf', Status: 'current' },
  { 'Ref ID': '', Title: 'no id' },
].flatMap(fields => { const row = doctrinalReferenceRow(fields); return row ? [row] : []; });

test('the deliverable doctrine is selected by format and the stated service or agency, with the owner\'s fallback and the IC analytic standards always present', () => {
  assert.equal(standards.length, 5, 'a row without a format is not a standard'); assert.equal(references.length, 6, 'a row without a Ref ID is not a reference');
  assert.deepEqual(['U.S. Army G-2', 'Air Force', 'USMC', 'Coast Guard', 'Joint Staff J2', 'OSD policy', 'DIA analyst', '', undefined, 'State Department'].map(agencyVariantFor), ['Army', 'DAF', 'DON', 'USCG', 'Joint', 'OSD', 'IC', '', '', 'State Department']);
  const army = selectDeliverableDoctrine(standards, references, 'Information Paper', 'Army staff audience');
  assert.equal(army.variant, 'Army'); assert.equal(army.fallback, false);
  assert.deepEqual(army.standards.map(row => row.agency), ['Army', 'IC']);
  assert.deepEqual(army.references.map(row => row.refId), ['AR-25-50', 'ICD-203', 'ICD-206'], 'the Army row\'s references, then the IC analytic row\'s, no duplicates');
  const unstated = selectDeliverableDoctrine(standards, references, 'Information Paper');
  assert.equal(unstated.fallback, true); assert.match(unstated.variant, /OSD \+ Joint/);
  assert.deepEqual(unstated.standards.map(row => row.agency), ['OSD', 'Joint', 'IC']);
  assert.deepEqual(unstated.references.map(row => row.refId), ['DODM-5110', 'ICD-203', 'ICD-206'], 'the superseded Joint manual is excluded');
  const briefing = selectDeliverableDoctrine(standards, references, 'Briefing', 'Space Force');
  assert.deepEqual(briefing.references.map(row => row.refId), ['ICD-203', 'ICD-206', 'ICD-208'], 'a format row with no IC row still carries the IC analytic standards from the references table');
  assert.equal(briefing.standards[0]?.refIds[0], 'AFH-33-337');
  assert.deepEqual(selectDeliverableDoctrine(standards, references, 'Talking Points', 'Navy').standards, [], 'a format the base does not cover answers with no standards');
});

test('the spec\'s exact column names are read, including parenthetical headings and Teable link fields', () => {
  const standard = formatStandardRow({ Format: 'Briefing', 'Agency variant': 'Army', 'Ref IDs': [{ id: 'rec1', title: 'R30' }, { id: 'rec2', title: 'R80' }], 'What the reference supplies (structure, required elements, analytic standard)': 'Structure', 'Selection rule': 'Army' });
  assert.deepEqual(standard, { format: 'Briefing', agency: 'Army', refIds: ['R30', 'R80'], supplies: 'Structure', selectionRule: 'Army' });
  const reference = doctrinalReferenceRow({ 'Ref ID': 'R30', Agency: 'Army', 'Publication number': 'AR 25-50', Title: 'Correspondence', 'Edition/date': '2020', 'Formats covered': 'Memorandum', 'Direct PDF URL': 'https://armypubs.army.mil/x.pdf', 'Landing URL': 'https://armypubs.army.mil/', 'Mirror (Y/N)': 'Y', 'Status (current/superseded)': 'superseded', 'Date retrieved': '2026-10-16', 'Access note': 'manual download required' });
  assert.equal(reference?.mirror, true); assert.equal(reference?.status, 'superseded'); assert.equal(reference?.accessNote, 'manual download required'); assert.equal(reference?.formats, 'Memorandum');
});

