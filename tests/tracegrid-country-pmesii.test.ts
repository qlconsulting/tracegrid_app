import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { referenceCountryCommand } from '../lib/tracegrid/command-source-catalog';
import { COUNTRY_PMESII, distinctivePhrases, pmesiiCellForQuote, pmesiiCorrections, pmesiiFactors, pmesiiForMission, pmesiiGuidelines, pmesiiReviewPlan, pmesiiSyncPlan, pmesiiVariables, type CountryPmesii } from '../lib/tracegrid/country-pmesii';

const row = (country: string, variable: CountryPmesii['variable'], factor: CountryPmesii['factor'], extra: Partial<CountryPmesii> = {}): CountryPmesii => {
  const seed = COUNTRY_PMESII.find(item => item.country === country && item.variable === variable && item.factor === factor);
  if (!seed) throw new Error(`missing ${country} ${variable} ${factor}`);
  return { ...seed, id: 'rec1', ...extra };
};

test('every covered country has a full PMESII matrix governed by the crosswalk', () => {
  const countries = [...referenceCountryCommand.keys()];
  assert.equal(COUNTRY_PMESII.length, countries.length * pmesiiVariables.length * pmesiiFactors.length);
  assert.equal(new Set(COUNTRY_PMESII.map(item => item.key)).size, COUNTRY_PMESII.length);
  assert.equal(pmesiiGuidelines.Political.Areas, 'District boundary, Party affiliation areas');
  assert.equal(pmesiiGuidelines.Information.Event, 'News cycles, Press conferences, Group meetings');
  assert.equal(pmesiiGuidelines.Military.Areas, 'Area of interest, Influence and operations, Safe havens');
  assert.equal(pmesiiGuidelines.Economic.People, 'Labor occupations, Business leaders, Consumption patterns, Avg. daily wage, Income distribution');
  for (const variable of pmesiiVariables) for (const factor of pmesiiFactors) {
    const phrases = distinctivePhrases.get(`${variable}:${factor}`) ?? [];
    assert.ok(phrases.some(item => item.weight >= 2) || phrases.filter(item => item.weight >= 1).length >= 2, `${variable} ${factor}`);
  }
  for (const country of countries) for (const variable of pmesiiVariables) for (const factor of pmesiiFactors) {
    const item = COUNTRY_PMESII.find(row => row.country === country && row.variable === variable && row.factor === factor);
    assert.equal(item?.guideline, pmesiiGuidelines[variable][factor]);
    assert.equal(item?.status, 'unassessed');
    assert.equal(item?.assessment, '');
  }
});

test('a newer sourced finding replaces an outdated cell and an older finding does not', () => {
  const cells = [
    row('Ukraine', 'Military', 'Areas', { assessment: 'Older note about a different place.', asOf: '2020-01-01T00:00:00.000Z', status: 'current' }),
    row('Ukraine', 'Economic', 'Structures', { id: 'rec2' }),
  ];
  const quote = 'The area of interest includes the eastern oblasts and the remaining safe havens along the supply corridor were confirmed in the latest public briefing.';
  const filled = pmesiiCorrections('Assess Ukrainian narrative coverage.', [{ quote, sourceUrl: 'https://www.pravda.com.ua/story', publishedAt: '2024-05-01T00:00:00.000Z' }], cells, new Date('2024-05-02T00:00:00.000Z'));
  assert.equal(filled.length, 1);
  assert.equal(filled[0].key, 'Ukraine:Military:Areas');
  assert.equal(filled[0].status, 'corrected');
  assert.equal(filled[0].previous, 'Older note about a different place.');
  assert.equal(filled[0].sourceUrl, 'https://www.pravda.com.ua/story');
  const older = pmesiiCorrections('Assess Ukrainian narrative coverage.', [{ quote, sourceUrl: 'https://www.pravda.com.ua/story', publishedAt: '2019-01-01T00:00:00.000Z' }], cells, new Date('2024-05-02T00:00:00.000Z'));
  assert.equal(older.length, 0);
  const stock = pmesiiCorrections('Read the Mexico markets.', [{ quote: 'Regional stockyards and the adjoining warehousing corridor reported a new public schedule for fuel deliveries this week.', sourceUrl: 'https://www.jornada.com.mx/story', publishedAt: '2024-06-01T00:00:00.000Z' }], [row('Mexico', 'Economic', 'Structures', { id: 'rec3' })], new Date('2024-06-02T00:00:00.000Z'));
  assert.equal(stock[0]?.status, 'current');
  assert.equal(stock[0]?.previous, '');
  assert.equal(pmesiiCorrections('Assess Ukraine and Mexico together.', [{ quote, sourceUrl: 'https://www.pravda.com.ua/story', publishedAt: '2024-05-01T00:00:00.000Z' }], cells).length, 0);
  assert.equal(pmesiiCellForQuote(quote)?.variable, 'Military');
  assert.equal(pmesiiForMission('Assess Ukrainian narrative coverage.').every(item => item.country === 'Ukraine'), true);
});

test('sync refreshes guidelines and does not clear a mission assessment', () => {
  const plan = pmesiiSyncPlan([
    { id: 'recKeep', key: 'Ukraine:Military:Areas', guideline: 'Outdated guideline' },
    { id: 'recSame', key: 'Ukraine:Political:Areas', guideline: pmesiiGuidelines.Political.Areas },
  ]);
  assert.equal(plan.guidelines.some(item => item.id === 'recKeep' && item.guideline === pmesiiGuidelines.Military.Areas), true);
  assert.equal(plan.guidelines.some(item => item.id === 'recSame'), false);
  assert.equal(plan.create.some(item => item.key === 'Ukraine:Military:Areas'), false);
  assert.equal(plan.guidelines.every(item => !('assessment' in item)), true);
});

test('weekly review marks an old sourced cell stale and leaves the text alone', () => {
  const now = new Date('2024-08-01T00:00:00.000Z');
  const plan = pmesiiReviewPlan([
    row('Ukraine', 'Military', 'Areas', { id: 'recOld', assessment: 'A sourced statement about safe havens.', asOf: '2024-01-01T00:00:00.000Z', reviewed: '2024-01-02T00:00:00.000Z current', status: 'current' }),
    row('Ukraine', 'Political', 'Event', { id: 'recFresh', assessment: 'A sourced statement about elections.', asOf: '2024-07-30T00:00:00.000Z', reviewed: '2024-07-30T00:00:00.000Z current', status: 'current' }),
    row('Ukraine', 'Social', 'Areas', { id: 'recEmpty', reviewed: '', status: 'unassessed' }),
  ], now);
  assert.deepEqual(plan.map(item => item.id), ['recOld', 'recEmpty']);
  assert.equal(plan[0].status, 'stale');
  assert.equal(plan[1].status, 'unassessed');
  assert.equal(JSON.stringify(plan).includes('safe havens'), false);
});

test('the weekly PMESII review is not the advertising job', () => {
  const code = readFileSync(new URL('../automation/country-pmesii-weekly.mjs', import.meta.url), 'utf8');
  assert.equal(/rival|RIVAL|monitor/i.test(code), false);
  assert.match(code, /tblXUbv1nuRZxla9LFy/);
  assert.match(code, /skip=/);
  assert.doesNotMatch(code, /tblcrgK1sk5tjJEqxLN/);
});
