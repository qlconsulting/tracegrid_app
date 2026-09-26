import { sqlQuery, createRecords, updateRecords } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { countryDirectoryRequested } from './automation-declaration';
import { COMMAND_SOURCE_REFERENCE, referenceCountryCommand, type CommandName } from './command-source-catalog';
import { countriesInReference } from './command-source-reference';
import { publicSourceUrl } from './source-retrieval/url';

/** PMESII for each covered country. The guideline on a cell is the input rule from the ASCOPE crosswalk. This directory is separate from Rival Ads. */
export const COUNTRY_PMESII_TABLE = 'tblXUbv1nuRZxla9LFy';

const fields = {
  key: 'fldMs0mbVJFgIWcyTht',
  command: 'flduh2jW56PSUf92kUk',
  country: 'fldq531em7EI62xFosR',
  variable: 'fld57lOyhz39uWv0e3B',
  factor: 'fldUl20AiiHaXkB7lzZ',
  guideline: 'fldYS79ZrcZClXff1wT',
  assessment: 'fld5whfbz8bswQZbF8e',
  previous: 'fldpkWQEU6X0e52Y7l4',
  sourceUrl: 'fldQlMIC8wWKnbIDGES',
  asOf: 'fldJPeBYmlS1PbZOd2M',
  reviewed: 'fldPaOAqc7PMymAhKh4',
  status: 'fldXHaV3ag3M2Bg3gfp',
  origin: 'fldPnUigtv3AX4sChz3',
} as const;

export const pmesiiVariables = ['Political', 'Military', 'Economic', 'Social', 'Infrastructure', 'Information'] as const;
export const pmesiiFactors = ['Areas', 'Structures', 'Capabilities', 'Organization', 'People', 'Event'] as const;
export type PmesiiVariable = typeof pmesiiVariables[number];
export type PmesiiFactor = typeof pmesiiFactors[number];
export type PmesiiStatus = 'unassessed' | 'current' | 'stale' | 'corrected';

/** Input rules for each PMESII section. Wording follows the country-table crosswalk. */
export const pmesiiGuidelines: Record<PmesiiVariable, Record<PmesiiFactor, string>> = {
  Political: {
    Areas: 'District boundary, Party affiliation areas',
    Structures: 'Government centers',
    Capabilities: 'Administration, Framework (legislative, judicial, etc.)',
    Organization: 'International partners, Political parties, etc.',
    People: 'Leaders, Partnerships',
    Event: 'Elections, Meetings, Speeches',
  },
  Military: {
    Areas: 'Area of interest, Influence and operations, Safe havens',
    Structures: 'Bases, Headquarters',
    Capabilities: 'Doctrine, Training, Materials, Manpower, Facilities, Equipment, etc.',
    Organization: 'Border guards, Corrections, Insurgents, Terrorists, Tribal militias, etc.',
    People: 'Key leaders',
    Event: 'Historical, Non-combat',
  },
  Economic: {
    Areas: 'Sectors, Formal/informal economies, Natural resources, Trade routes, Movement of goods and services',
    Structures: 'Banking, Fuel, Manufacturing, Warehousing, Markets, Stockyards',
    Capabilities: 'Fiscal (currency, monetary policy)',
    Organization: 'Business organizations, Guilds, Labor unions, Volunteer groups',
    People: 'Labor occupations, Business leaders, Consumption patterns, Avg. daily wage, Income distribution',
    Event: 'Agricultural and market schedules, Harvesting periods, Market days, Paydays, Planting schedule',
  },
  Social: {
    Areas: 'Diaspora, Camps, Enclaves, Migration pattern, Neighborhood, Boundaries of influence',
    Structures: 'Penal facilities, Historical structures and facilities, Libraries, Schools and universities, Stadiums',
    Capabilities: 'Medical, Language and dialects, Social networks, Property records and control',
    Organization: 'Clan, Community, Criminal, Familial, Patriotic and service organizations, Religions, Tribes, etc.',
    People: 'Education, Ethnicity, Key figures, Racial structure, Vulnerable populations, Gender roles, etc.',
    Event: 'Celebrations, Census, Civil disturbance, Criminal, National holidays, Religious holidays',
  },
  Infrastructure: {
    Areas: 'Commercial, Industrial, Residential, Rural, Urban',
    Structures: 'Emergency shelters, Energy (distribution, natural gas, power plants), Medical (hospitals), Public buildings, Transportation (airfields, bridges, ports and harbors, railroads, roadways and subways), Waste treatment and storage, Water treatment and storage',
    Capabilities: 'Clean water, Clothing, Communication system, Law enforcement, Firefighting, Medical capacity, Sanitation',
    Organization: 'Government ministries, Business communities',
    People: 'Officials, Local people, Business communities, Facility managers, Workers, etc.',
    Event: 'Maintenance activities, Construction of projects',
  },
  Information: {
    Areas: 'Coverage of different media types',
    Structures: 'Communication (lines, towers), Command and control systems, Internet services, Cellular and mobile services, Postal service, Print shops, Telephone',
    Capabilities: 'Indigenous communications networks, communication links to other areas, Internet access, Printed materials, Propaganda mechanisms, Radio, Television, Messaging, etc.',
    Organization: 'Media groups, Influential groups, Foreign governments, International organization groups, etc.',
    People: 'Decision makers, Leaders, Newspaper publishers, Journalists, Media',
    Event: 'News cycles, Press conferences, Group meetings',
  },
};

export type CountryPmesii = {
  key: string;
  command: CommandName;
  country: string;
  variable: PmesiiVariable;
  factor: PmesiiFactor;
  guideline: string;
  assessment: string;
  previous: string;
  sourceUrl: string;
  asOf: string;
  reviewed: string;
  status: PmesiiStatus;
  origin: 'framework' | 'mission';
  id?: string;
};

const sourceCategory: Record<PmesiiVariable, string> = {
  Political: 'foreign-government',
  Military: 'defense',
  Economic: 'web',
  Social: 'web',
  Infrastructure: 'web',
  Information: 'foreign-media',
};

function startingPage(country: string, variable: PmesiiVariable): string {
  const category = country === 'United States'
    ? (variable === 'Political' ? 'us-government' : variable === 'Information' ? 'us-media' : sourceCategory[variable])
    : sourceCategory[variable];
  return COMMAND_SOURCE_REFERENCE.find(item => item.country === country && item.category === category)?.url ?? '';
}

function build(): CountryPmesii[] {
  const countries = [...referenceCountryCommand.keys()];
  return countries.flatMap(country => {
    const command = referenceCountryCommand.get(country);
    if (!command) return [];
    return pmesiiVariables.flatMap(variable => pmesiiFactors.map(factor => ({
      key: `${country}:${variable}:${factor}`,
      command,
      country,
      variable,
      factor,
      guideline: pmesiiGuidelines[variable][factor],
      assessment: '',
      previous: '',
      sourceUrl: startingPage(country, variable),
      asOf: '',
      reviewed: '',
      status: 'unassessed' as const,
      origin: 'framework' as const,
    })));
  });
}

export const COUNTRY_PMESII: CountryPmesii[] = build();

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

function guidelinePhrases(guideline: string): string[] {
  return [...new Set(guideline.split(/,|\(|\)/).map(part => normalize(part)).filter(part => part.length >= 4 && part !== 'etc'))];
}

const distinctivePhrases: ReadonlyMap<string, readonly { phrase: string; weight: number }[]> = (() => {
  const owners = new Map<string, string[]>();
  for (const variable of pmesiiVariables) for (const factor of pmesiiFactors) {
    const key = `${variable}:${factor}`;
    for (const phrase of guidelinePhrases(pmesiiGuidelines[variable][factor])) owners.set(phrase, [...(owners.get(phrase) ?? []), key]);
  }
  const byCell = new Map<string, { phrase: string; weight: number }[]>();
  for (const [phrase, cells] of owners) {
    if (cells.length !== 1) continue;
    const words = phrase.split(' ').filter(Boolean).length;
    const weight = words >= 2 ? words : phrase.length >= 8 ? 2 : 1;
    byCell.set(cells[0], [...(byCell.get(cells[0]) ?? []), { phrase, weight }]);
  }
  return byCell;
})();

export function pmesiiCellForQuote(quote: string): { variable: PmesiiVariable; factor: PmesiiFactor } | null {
  const text = normalize(quote);
  if (text.length < 40) return null;
  let best: { key: string; score: number } | null = null;
  let tied = false;
  for (const [key, phrases] of distinctivePhrases) {
    const score = phrases.reduce((sum, item) => sum + (text.includes(item.phrase) ? item.weight : 0), 0);
    if (score < 2) continue;
    if (!best || score > best.score) { best = { key, score }; tied = false; }
    else if (score === best.score) tied = true;
  }
  if (!best || tied) return null;
  const [variable, factor] = best.key.split(':') as [PmesiiVariable, PmesiiFactor];
  return { variable, factor };
}

const blockedHosts = ['facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com', 'youtube.com', 'youtu.be', 'google.com', 'wikipedia.org', 'reddit.com', 'linkedin.com', 'apple.com', 'microsoft.com', 'amazonaws.com', 'cloudfront.net', 't.co', 'bit.ly'];

function allowedSource(value: string): string {
  try {
    const url = publicSourceUrl(value);
    const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '').toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (host === 'example' || host.endsWith('.example')) return '';
    if (blockedHosts.some(item => host === item || host.endsWith(`.${item}`))) return '';
    if ([...url.searchParams.keys()].some(key => /token|secret|password|api.?key/i.test(key))) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export type PmesiiFinding = { quote: string; sourceUrl: string; publishedAt?: string | null };
export type PmesiiCorrection = { id?: string; key: string; assessment: string; previous: string; sourceUrl: string; asOf: string; reviewed: string; status: 'current' | 'corrected'; origin: 'mission' };

const week = 7 * 24 * 60 * 60 * 1000;
const tenYears = 10 * 365.25 * 24 * 60 * 60 * 1000;
const repealedQuote = /\b(?:superseded|repealed|no longer in force|no longer effective|rescinded)\b/i;

/** A validated finding may fill an empty cell or replace an older statement when it is newer and fits one guideline. */
export function pmesiiCorrections(text: string, findings: readonly PmesiiFinding[], rows: readonly CountryPmesii[], now = new Date()): PmesiiCorrection[] {
  const named = countriesInReference(text);
  if (named.length !== 1) return [];
  const country = named[0];
  const used = new Set<string>();
  const corrections: PmesiiCorrection[] = [];
  for (const finding of findings) {
    if (corrections.length >= 6) break;
    const sourceUrl = allowedSource(finding.sourceUrl);
    const quote = finding.quote.replace(/\s+/g, ' ').trim();
    if (repealedQuote.test(quote)) continue;
    const quotedCountries = countriesInReference(quote);
    if (quotedCountries.length && !quotedCountries.includes(country)) continue;
    const cell = sourceUrl && quote.length >= 40 ? pmesiiCellForQuote(quote) : null;
    if (!cell) continue;
    const row = rows.find(item => item.country === country && item.variable === cell.variable && item.factor === cell.factor);
    if (!row || used.has(row.key)) continue;
    const published = Date.parse(finding.publishedAt ?? '');
    const asOf = Date.parse(row.asOf);
    const hasDate = Number.isFinite(published);
    if (hasDate && (published > now.getTime() || now.getTime() - published > tenYears)) continue;
    const newer = hasDate && (!Number.isFinite(asOf) || published > asOf);
    const assessment = quote.slice(0, 700);
    const current = row.assessment.trim();
    const same = current.length > 0 && (normalize(current).includes(normalize(assessment).slice(0, 80)) || normalize(assessment).includes(normalize(current).slice(0, 80)));
    if (current && !newer) continue;
    used.add(row.key);
    const stamp = now.toISOString();
    corrections.push({
      id: row.id,
      key: row.key,
      assessment,
      previous: current && !same ? current.slice(0, 700) : row.previous,
      sourceUrl,
      asOf: hasDate ? new Date(published).toISOString() : row.asOf,
      reviewed: `${stamp} ${current && !same ? 'corrected' : 'current'}`,
      status: current && !same ? 'corrected' : 'current',
      origin: 'mission',
    });
  }
  return corrections;
}

export type PmesiiReview = { id: string; status: PmesiiStatus; reviewed: string };

/** Weekly review marks an aging sourced cell stale and leaves the guideline and assessment text in place. */
export function pmesiiReviewPlan(rows: readonly CountryPmesii[], now = new Date(), limit = 180): PmesiiReview[] {
  const at = now.getTime();
  const due = rows.filter(row => {
    const stamp = Date.parse(row.reviewed.split(' ')[0] || '');
    return !row.id || !Number.isFinite(stamp) || at - stamp >= week;
  }).slice(0, limit);
  return due.flatMap(row => {
    if (!row.id) return [];
    const asOf = Date.parse(row.asOf);
    const fresh = row.assessment.trim().length > 0 && Number.isFinite(asOf) && at - asOf < week;
    const status: PmesiiStatus = row.assessment.trim() ? (fresh ? (row.status === 'corrected' ? 'corrected' : 'current') : 'stale') : 'unassessed';
    return [{ id: row.id, status, reviewed: `${now.toISOString()} ${status}` }];
  });
}

export function pmesiiSyncPlan(existing: readonly { id: string; key: string; guideline: string }[], seed = COUNTRY_PMESII) {
  const saved = new Map(existing.map(row => [row.key, row]));
  return {
    create: seed.filter(item => !saved.has(item.key)),
    guidelines: seed.flatMap(item => {
      const row = saved.get(item.key);
      return row && row.guideline !== item.guideline ? [{ id: row.id, guideline: item.guideline }] : [];
    }),
  };
}

type SavedRow = CountryPmesii & { id: string };

const READ_PAGE = 500;

function savedRow(row: Record<string, unknown>): SavedRow {
  return {
    id: String(row.__id),
    key: String(row.PMESII_Key ?? ''),
    command: String(row.Command ?? '') as CommandName,
    country: String(row.Country ?? ''),
    variable: String(row.Variable ?? '') as PmesiiVariable,
    factor: String(row.Factor ?? '') as PmesiiFactor,
    guideline: String(row.Guideline ?? ''),
    assessment: String(row.Assessment ?? ''),
    previous: String(row.Previous ?? ''),
    sourceUrl: String(row.Source_URL ?? ''),
    asOf: String(row.As_Of ?? ''),
    reviewed: String(row.Reviewed ?? ''),
    status: String(row.Status ?? 'unassessed') as PmesiiStatus,
    origin: String(row.Origin ?? 'framework') === 'mission' ? 'mission' : 'framework',
  };
}

export async function readCountryPmesii(): Promise<SavedRow[]> {
  const saved: SavedRow[] = [];
  for (let offset = 0; offset < 20000; offset += READ_PAGE) {
    const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "PMESII_Key", "Command", "Country", "Variable", "Factor", "Guideline", "Assessment", "Previous", "Source_URL", "As_Of", "Reviewed", "Status", "Origin" FROM "${TRACEGRID_BASE_ID}"."${COUNTRY_PMESII_TABLE}" ORDER BY "__id" LIMIT ${READ_PAGE} OFFSET ${offset}`);
    saved.push(...rows.map(savedRow));
    if (rows.length < READ_PAGE) break;
  }
  return saved;
}

const createFields = (item: CountryPmesii) => ({
  [fields.key]: item.key,
  [fields.command]: item.command,
  [fields.country]: item.country,
  [fields.variable]: item.variable,
  [fields.factor]: item.factor,
  [fields.guideline]: item.guideline,
  [fields.assessment]: item.assessment,
  [fields.previous]: item.previous,
  [fields.sourceUrl]: item.sourceUrl,
  [fields.asOf]: item.asOf,
  [fields.reviewed]: item.reviewed,
  [fields.status]: item.status,
  [fields.origin]: item.origin,
});

export async function syncCountryPmesii() {
  const existing = await readCountryPmesii();
  const plan = pmesiiSyncPlan(existing);
  for (let index = 0; index < plan.create.length; index += 20) {
    await createRecords(COUNTRY_PMESII_TABLE, plan.create.slice(index, index + 20).map(item => ({ fields: createFields(item) })));
  }
  for (let index = 0; index < plan.guidelines.length; index += 20) {
    await updateRecords(COUNTRY_PMESII_TABLE, plan.guidelines.slice(index, index + 20).map(item => ({ id: item.id, fields: { [fields.guideline]: item.guideline } })));
  }
  return { count: COUNTRY_PMESII.length, created: plan.create.length, guidelines: plan.guidelines.length, kept: existing.length };
}

export async function applyCountryPmesii(text: string, findings: readonly PmesiiFinding[], now = new Date()) {
  if (process.env.NODE_TEST_CONTEXT) return { updated: 0, country: '' };
  const named = countriesInReference(text);
  if (named.length !== 1) return { updated: 0, country: '' };
  const saved = await readCountryPmesii();
  const corrections = pmesiiCorrections(text, findings, saved, now);
  const updates = corrections.flatMap(item => item.id ? [{
    id: item.id,
    fields: {
      [fields.assessment]: item.assessment,
      [fields.previous]: item.previous,
      [fields.sourceUrl]: item.sourceUrl,
      [fields.asOf]: item.asOf,
      [fields.reviewed]: item.reviewed,
      [fields.status]: item.status,
      [fields.origin]: item.origin,
    },
  }] : []);
  for (let index = 0; index < updates.length; index += 20) await updateRecords(COUNTRY_PMESII_TABLE, updates.slice(index, index + 20));
  return { updated: updates.length, country: named[0] };
}

export async function reviewCountryPmesii(now = new Date(), limit = 180) {
  const saved = await readCountryPmesii();
  const plan = pmesiiReviewPlan(saved, now, limit);
  for (let index = 0; index < plan.length; index += 20) {
    await updateRecords(COUNTRY_PMESII_TABLE, plan.slice(index, index + 20).map(item => ({ id: item.id, fields: { [fields.status]: item.status, [fields.reviewed]: item.reviewed } })));
  }
  const waiting = saved.filter(row => {
    const stamp = Date.parse(row.reviewed.split(' ')[0] || '');
    return !Number.isFinite(stamp) || now.getTime() - stamp >= week;
  }).length;
  return { checked: plan.length, waiting: Math.max(0, waiting - plan.length) };
}

export function pmesiiForMission(text: string, rows = COUNTRY_PMESII): CountryPmesii[] {
  if (!countryDirectoryRequested(text)) return [];
  const named = countriesInReference(text).slice(0, 3);
  if (!named.length) return [];
  const wanted = new Set(named);
  return rows.filter(row => wanted.has(row.country));
}

export { distinctivePhrases };
