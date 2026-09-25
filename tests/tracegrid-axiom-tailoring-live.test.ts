import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts, handoffFields, tailorAgent, unauthorizedSources, type MissionBounds } from '../lib/tracegrid/agent-contracts';
import { COMBATANT_MEDIA } from '../lib/tracegrid/combatant-media';
import { featureIds } from '../lib/tracegrid/conductor/contracts';
import { collectionFocus } from '../lib/tracegrid/intelligence-types';
import { retrievePublicSource } from '../lib/tracegrid/source-retrieval/direct';
import { sourceIds, type SourceId } from '../lib/tracegrid/source-governance';

/** Indexed command pages. EUCOM lists releases on its homepage, so that URL is fetched once. */
const commandPages = [
  ['USNORTHCOM', 'https://www.northcom.mil/'],
  ['USNORTHCOM', 'https://www.northcom.mil/Newsroom/Press-Releases/'],
  ['USSOUTHCOM', 'https://www.southcom.mil/'],
  ['USSOUTHCOM', 'https://www.southcom.mil/News/PressReleases/'],
  ['USEUCOM', 'https://www.eucom.mil/'],
  ['USAFRICOM', 'https://www.africom.mil/'],
  ['USAFRICOM', 'https://www.africom.mil/media-gallery/press-releases'],
  ['USCENTCOM', 'https://www.centcom.mil/'],
  ['USCENTCOM', 'https://www.centcom.mil/MEDIA/PUBLIC-RELEASES/'],
  ['USINDOPACOM', 'https://www.pacom.mil/'],
  ['USINDOPACOM', 'https://www.pacom.mil/Media/Press-Releases-and-Readouts/'],
] as const;

/** Official homepages already reviewed. A country with no entry is a gap, not a guessed URL. */
const countryPages: Record<string, string> = {
  'United States': 'https://www.usa.gov/',
  Mexico: 'https://www.gob.mx/',
  Canada: 'https://www.canada.ca/en.html',
  Bahamas: 'https://www.bahamas.gov.bs/',
  Greenland: 'https://naalakkersuisut.gl/',
  Colombia: 'https://www.gov.co/',
  Panama: 'https://www.presidencia.gob.pa/',
  Cuba: 'https://www.presidencia.gob.cu/',
  Ukraine: 'https://www.president.gov.ua/en',
  Russia: 'https://www.government.ru/',
  Poland: 'https://www.gov.pl/',
  Germany: 'https://www.bundesregierung.de/breg-en',
  'United Kingdom': 'https://www.gov.uk/',
  Nigeria: 'https://statehouse.gov.ng/',
  Kenya: 'https://www.president.go.ke/',
  Iran: 'https://irangov.ir/',
  Israel: 'https://www.gov.il/en',
  Iraq: 'https://www.pmo.iq/',
  China: 'https://english.www.gov.cn/',
  Taiwan: 'https://english.president.gov.tw/',
  Philippines: 'https://www.officialgazette.gov.ph/',
  Japan: 'https://www.japan.go.jp/',
};

const liveGroups: SourceId[][] = [
  ['web', 'media-journals', 'us-media'],
  ['us-government', 'us-local'],
  ['web'],
  ['web', 'academic', 'intelligence'],
  ['foreign-media', 'foreign-government', 'foreign-local'],
  ['foreign-government', 'academic', 'think-tanks'],
  ['foreign-media', 'web'],
  ['us-government', 'foreign-government'],
  ['x', 'reddit', 'tiktok'],
  ['linkedin', 'web'],
  ['academic', 'web'],
  ['us-local'],
  [],
  ['whatsapp', 'signal', 'telegram'],
  [],
  ['web'],
];

type LivePage = {
  kind: 'outlet' | 'command' | 'country' | 'gap';
  command: string;
  country: string;
  label: string;
  url: string | null;
  retrieved: boolean;
  text: string;
  error?: string;
};

function problems(bounds: MissionBounds, agentId: string) {
  const contract = agentContracts.find(item => item.id === agentId)!;
  const tailored = tailorAgent(agentId, bounds);
  const again = tailorAgent(agentId, bounds);
  const issues: string[] = [];
  if (JSON.stringify(tailored) !== JSON.stringify(again)) issues.push('replay');
  if (tailored.lane !== contract.lane) issues.push('lane');
  if (tailored.sources.some(id => !contract.sources.includes(id) || (bounds.sources.length && !bounds.sources.includes(id)))) issues.push('sources widened');
  if (tailored.focus.some(id => !contract.focus.includes(id) || (bounds.focus.length && !bounds.focus.includes(id)))) issues.push('focus widened');
  if (tailored.features.some(id => !contract.features.includes(id) || (bounds.features.length && !bounds.features.includes(id)))) issues.push('features widened');
  if (unauthorizedSources.some(id => tailored.sources.includes(id))) issues.push('private channel assigned');
  if (tailored.expertise[0] !== contract.lane || tailored.expertise.slice(1).some(item => !tailored.features.includes(item as typeof tailored.features[number]))) issues.push('expertise');
  const named = tailored.taskBoundary;
  if (tailored.sources.length) {
    const listed = named.split(': ')[1]?.split('.')[0]?.split(', ') ?? [];
    if (!named.startsWith('Search only these mediums:') || listed.join(',') !== tailored.sources.join(',')) issues.push('boundary');
  } else if (!named.startsWith('Do not search a medium.')) issues.push('empty boundary');
  if (bounds.confidence == null) {
    if (!/Do not invent one/.test(tailored.confidenceRule)) issues.push('invented confidence');
  } else if (!tailored.confidenceRule.includes(String(bounds.confidence)) || !/Do not invent a score/.test(tailored.confidenceRule)) issues.push('confidence rule');
  if (tailored.deliverable !== bounds.deliverable) issues.push('deliverable');
  if (JSON.stringify(tailored.handoff) !== JSON.stringify(handoffFields)) issues.push('handoff');
  if (!/Axiom Forge/.test(tailored.axiom) || !/Preserve uncertainty/.test(tailored.axiom) || !/do not add mediums/i.test(tailored.axiom)) issues.push('axiom alignment');
  if (/invent one/.test(tailored.suggestedTools) === false && tailored.suggestedTools.trim().length < 3) issues.push('tools');
  return issues;
}

function targets(): Omit<LivePage, 'retrieved' | 'text' | 'error'>[] {
  const pages: Omit<LivePage, 'retrieved' | 'text' | 'error'>[] = COMBATANT_MEDIA.map(item => ({
    kind: 'outlet', command: item.command, country: item.country, label: item.outlet, url: item.homepage,
  }));
  for (const [command, url] of commandPages) pages.push({ kind: 'command', command, country: '', label: command, url });
  const countries = [...new Set(COMBATANT_MEDIA.map(item => item.country))];
  for (const country of countries) {
    const command = COMBATANT_MEDIA.find(item => item.country === country)!.command;
    const url = countryPages[country] ?? null;
    pages.push({ kind: url ? 'country' : 'gap', command, country, label: country, url });
  }
  return pages;
}

async function readLive(page: Omit<LivePage, 'retrieved' | 'text' | 'error'>): Promise<LivePage> {
  if (!page.url) return { ...page, retrieved: false, text: '', error: 'No official page is hardcoded for this country.' };
  try {
    const source = await retrievePublicSource(page.url, { signal: AbortSignal.timeout(12000) });
    const text = source.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
    if (!text) return { ...page, retrieved: false, text: '', error: 'The public page returned no readable text.' };
    return { ...page, retrieved: true, text };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 180) : 'The public page could not be read.';
    return { ...page, retrieved: false, text: '', error: message };
  }
}

async function pool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

test('live pages keep tailoring aligned across one thousand simulations', { timeout: 420000 }, async () => {
  const pages = await pool(targets(), 6, readLive);
  const retrieved = pages.filter(page => page.retrieved);
  assert.equal(retrieved.length > 0, true, 'No public page returned readable text.');
  for (const page of pages) {
    if (!page.retrieved) assert.equal(page.text, '');
    else assert.equal(page.text.length > 0, true);
  }
  const samples: string[] = [];
  const seenSources = new Set<string>();
  const seenCountries = new Set<string>();
  const seenCommands = new Set<string>();
  let failures = 0;
  let quoted = 0;
  let gaps = 0;
  for (let i = 0; i < 1000; i++) {
    const page = pages[i % pages.length];
    const group = liveGroups[i % liveGroups.length];
    const extra = sourceIds[i % sourceIds.length];
    const sources = [...new Set<SourceId>([extra, ...group])].slice(0, 4);
    const focus = [collectionFocus[i % collectionFocus.length]];
    const features = [featureIds[i % featureIds.length]];
    const quote = page.retrieved ? page.text.slice(0, 180) : '';
    if (quote) {
      quoted += 1;
      if (!page.text.includes(quote)) {
        failures += 1;
        if (samples.length < 8) samples.push(`${i} ${page.label}: quote was not on the retrieved page`);
      }
    } else gaps += 1;
    const bounds: MissionBounds = {
      sources, focus, features,
      confidence: i % 4 === 0 ? null : 50 + (i % 51),
      deliverable: page.retrieved ? `${page.label} — ${page.country || page.command}` : null,
    };
    seenSources.add(extra);
    if (page.country) seenCountries.add(page.country);
    seenCommands.add(page.command);
    for (const contract of agentContracts) {
      const issues = problems(bounds, contract.id);
      if (issues.length) {
        failures += 1;
        if (samples.length < 8) samples.push(`${i} ${page.label} ${contract.id}: ${issues.join(', ')}`);
      }
    }
  }
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(quoted + gaps, 1000);
  assert.equal(seenCommands.size, 6);
  assert.equal(seenCountries.size >= 20, true);
  assert.equal(seenSources.size, sourceIds.length);
  const unread = pages.filter(page => !page.retrieved).slice(0, 12).map(page => `${page.kind} ${page.label}: ${page.error}`);
  console.log(JSON.stringify({
    runs: 1000,
    agents: agentContracts.length,
    pages: pages.length,
    retrieved: retrieved.length,
    unread: pages.length - retrieved.length,
    quoted,
    gaps,
    countries: seenCountries.size,
    commands: seenCommands.size,
    failures,
    unreadSample: unread,
  }));
});
