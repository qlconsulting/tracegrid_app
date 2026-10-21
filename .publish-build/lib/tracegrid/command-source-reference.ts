import { sqlQuery, createRecords, updateRecords, deleteRecord } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { countryDirectoryRequested } from './automation-declaration';
import { commandsForText } from './combatant-command-sites';
import { COMBATANT_COMMANDS, safeHomepageFetch } from './combatant-media';
import { publicSourceUrl } from './source-retrieval/url';
import {
  COMMAND_SOURCE_REFERENCE, referenceCategories, referenceCountryCommand, usEquivalentCategory,
  type CommandName, type ReferenceCategory, type SourceReference,
} from './command-source-catalog';

/** Separate from Combatant Media and Rival Ads. Rows may be added when a new outlet is uncovered. */
export const SOURCE_REFERENCE_TABLE = 'tblxJ17aow4CuFJ7xCT';
const fields = {
  key: 'fld9tTX6hJThcC4BWpA',
  command: 'fldTNuOdbRn2NjDLNl7',
  country: 'fldI10Y07cuwtTcf1uf',
  category: 'fld2M8MVVsBOOPt0hOg',
  side: 'fld85V8KF8tcKLvmUxv',
  name: 'fld0D4WvhirbDwXrtGH',
  url: 'fldB5jikVGqtPQRy3Gg',
  note: 'fld5x7NbmdsFJIpbUuS',
  lastScrub: 'fldsC3fh4kWyRSVtowd',
  scrubStatus: 'fldOPEDN1enc25qEtjy',
  origin: 'fldmKfuVzK8ZjjfwZlz',
} as const;

const aliases: readonly (readonly [string, string])[] = [
  ['Britain', 'United Kingdom'], ['Great Britain', 'United Kingdom'], ['UK', 'United Kingdom'],
  ['PRC', 'China'], ['DPRK', 'North Korea'], ['Russian', 'Russia'], ['Ukrainian', 'Ukraine'],
  ['Polish', 'Poland'], ['German', 'Germany'], ['Japanese', 'Japan'], ['Iranian', 'Iran'],
  ['Iraqi', 'Iraq'], ['Syrian', 'Syria'], ['Israeli', 'Israel'], ['Yemeni', 'Yemen'],
  ['Mexican', 'Mexico'], ['Canadian', 'Canada'], ['Cuban', 'Cuba'], ['Haitian', 'Haiti'],
  ['Colombian', 'Colombia'], ['Venezuelan', 'Venezuela'], ['Taiwanese', 'Taiwan'],
  ['Filipino', 'Philippines'], ['Philippine', 'Philippines'], ['Somali', 'Somalia'],
  ['Nigerian', 'Nigeria'], ['Kenyan', 'Kenya'], ['Libyan', 'Libya'],
];
const boundary = (value: string) => new RegExp(`(?:^|[^a-z0-9])${value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^a-z0-9]|$)`, 'i');
const expand = (text: string) => aliases.reduce((value, [from, to]) => value.replace(boundary(from), ` ${to} `), text);

export function countriesInReference(text: string): string[] {
  const expanded = expand(text);
  return [...referenceCountryCommand.keys()].filter(country => boundary(country).test(expanded));
}

const explicitCommand = (text: string) => COMBATANT_COMMANDS.filter(command => new RegExp(`\\b${command}\\b`, 'i').test(text));

export function commandsInReference(text: string): CommandName[] {
  if (!countryDirectoryRequested(text)) return explicitCommand(text);
  const found = new Set<CommandName>(commandsForText(text));
  for (const country of countriesInReference(text)) {
    const command = referenceCountryCommand.get(country);
    if (command) found.add(command);
  }
  return COMBATANT_COMMANDS.filter(command => found.has(command));
}

export function activeReferenceCategories(scope?: { mode?: string; sources?: readonly string[] } | null): ReadonlySet<string> | null {
  if (!scope || scope.mode !== 'selected') return null;
  const selected = new Set(scope.sources ?? []);
  if (selected.has('us-government') || selected.has('foreign-government')) selected.add('defense');
  return selected;
}

/** Full directory slice for the countries and commands named in the mission, plus the U.S. equivalents. */
export function referenceForMission(text: string, categories: ReadonlySet<string> | null = null, sources = COMMAND_SOURCE_REFERENCE): SourceReference[] {
  if (!countryDirectoryRequested(text) && !explicitCommand(text).length) return [];
  const named = new Set(countriesInReference(text));
  const commands = commandsInReference(text);
  if (!named.size && !commands.length) return [];
  if (!named.size) for (const item of sources) if (item.side === 'country' && commands.includes(item.command)) named.add(item.country);
  const includeUs = named.size > 0;
  return sources.filter(item => {
    if (categories && !categories.has(item.category)) return false;
    if (item.side === 'us-equivalent') return includeUs;
    return named.has(item.country);
  });
}

/** Prompt-sized lead list. The table holds the rest, and new outlets can still be added. */
export function referenceSlice(rows: SourceReference[], limit = 72): SourceReference[] {
  const defense = rows.filter(item => item.category === 'defense');
  const picked = [...defense];
  const seen = new Map<string, number>();
  for (const item of rows) {
    if (item.category === 'defense') continue;
    const id = `${item.country}|${item.category}|${item.side}`;
    const count = seen.get(id) ?? 0;
    if (count >= 4) continue;
    seen.set(id, count + 1);
    picked.push(item);
    if (picked.length >= limit) break;
  }
  return picked.slice(0, limit);
}

const hostOf = (value: string) => {
  try { return new URL(value).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
};
const sameHost = (left: string, right: string) => left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);

export function referenceCoverageGap(text: string, urls: readonly string[], scope?: { mode?: string; sources?: readonly string[] } | null, sources = COMMAND_SOURCE_REFERENCE): string | null {
  const rows = referenceForMission(text, activeReferenceCategories(scope), sources);
  if (!rows.length) return null;
  const hosts = urls.map(hostOf).filter(Boolean);
  const groups = new Map<string, SourceReference[]>();
  for (const item of rows) {
    const id = `${item.country}|${item.category}|${item.side}`;
    groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  const missed = [...groups.values()].filter(list => !list.some(item => hosts.some(host => sameHost(host, hostOf(item.url)))));
  if (!missed.length) return null;
  const sample = missed.slice(0, 6).map(list => `${list[0].country} ${list[0].category} (${list.length} known)`).join('; ');
  const rest = missed.length > 6 ? ` and ${missed.length - 6} more categories` : '';
  return `Source reference coverage is incomplete. Collected evidence did not hit a known outlet for: ${sample}${rest}. Command Source Reference is the open directory and is separate from Rival Ads. A miss is a lead, not proof the category was empty.`.slice(0, 2000);
}

const blockedHosts = ['facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com', 'youtube.com', 'youtu.be', 'google.com', 'wikipedia.org', 'reddit.com', 'linkedin.com', 'apple.com', 'microsoft.com', 'amazonaws.com', 'cloudfront.net', 't.co', 'bit.ly', 'doubleclick.net', 'googletagmanager.com'];
const blocked = (host: string) => blockedHosts.some(item => host === item || host.endsWith(`.${item}`));
const categorySet = new Set<string>(referenceCategories);

/** A collected public host that is not already in the directory. One named country is required so the row is not guessed across several places. */
export function outletsToRemember(text: string, evidence: readonly { url: string; category?: string }[], sources = COMMAND_SOURCE_REFERENCE): SourceReference[] {
  const named = countriesInReference(text);
  if (named.length !== 1) return [];
  const country = named[0];
  const command = referenceCountryCommand.get(country);
  if (!command) return [];
  const known = sources.flatMap(item => [hostOf(item.url)]);
  const seen = new Set<string>();
  const found: SourceReference[] = [];
  for (const item of evidence) {
    if (!item.category || !categorySet.has(item.category)) continue;
    const category = item.category as ReferenceCategory;
    const foreign = country !== 'United States';
    if (foreign && category.startsWith('us-')) continue;
    if (!foreign && category.startsWith('foreign-')) continue;
    let publicUrl: URL;
    try { publicUrl = publicSourceUrl(item.url); } catch { continue; }
    const host = hostOf(publicUrl.href);
    if (!host || blocked(host) || known.some(current => sameHost(current, host)) || seen.has(`${category}:${host}`)) continue;
    seen.add(`${category}:${host}`);
    found.push({
      key: `discovered:${command}:${country}:${category}:${host}`.slice(0, 180),
      command, country, category, side: foreign ? 'country' : 'us-equivalent',
      name: host, url: `https://${host}/`, origin: 'discovered',
      note: 'Uncovered during collection. Confirm the outlet name. This directory is separate from Rival Ads and stays open for later outlets.',
    });
  }
  return found;
}

export function sourceReferenceSyncPlan(existing: readonly { id: string; key: string; url: string }[], seed = COMMAND_SOURCE_REFERENCE) {
  const saved = new Map(existing.map(row => [row.key, row]));
  const seedKeys = new Set(seed.map(item => item.key));
  return {
    create: seed.filter(item => !saved.has(item.key)),
    update: seed.filter(item => saved.has(item.key) && saved.get(item.key)!.url !== item.url),
    removeIds: existing.filter(row => !row.key.startsWith('discovered:') && !seedKeys.has(row.key)).map(row => row.id),
  };
}

const recordFields = (item: SourceReference, scrub?: { lastScrub?: string; scrubStatus?: string }) => ({
  [fields.key]: item.key,
  [fields.command]: item.command,
  [fields.country]: item.country,
  [fields.category]: item.category,
  [fields.side]: item.side,
  [fields.name]: item.name,
  [fields.url]: item.url,
  [fields.note]: item.note,
  [fields.origin]: item.origin,
  ...(scrub?.lastScrub !== undefined ? { [fields.lastScrub]: scrub.lastScrub } : {}),
  ...(scrub?.scrubStatus !== undefined ? { [fields.scrubStatus]: scrub.scrubStatus } : {}),
});

type SavedRow = { id: string; key: string; url: string; lastScrub: string; scrubStatus: string; command: string; country: string; category: string; side: string; name: string; note: string; origin: string };

const READ_PAGE = 500;

function savedRow(row: Record<string, unknown>): SavedRow {
  return {
    id: String(row.__id), key: String(row.Source_Key ?? ''), command: String(row.Command ?? ''), country: String(row.Country ?? ''),
    category: String(row.Category ?? ''), side: String(row.Side ?? ''), name: String(row.Name ?? ''), url: String(row.URL ?? ''),
    note: String(row.Note ?? ''), lastScrub: String(row.Last_Scrub ?? ''), scrubStatus: String(row.Scrub_Status ?? ''), origin: String(row.Origin ?? ''),
  };
}

export async function readSourceReference(): Promise<SavedRow[]> {
  const saved: SavedRow[] = [];
  for (let offset = 0; offset < 20000; offset += READ_PAGE) {
    const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Source_Key", "Command", "Country", "Category", "Side", "Name", "URL", "Note", "Last_Scrub", "Scrub_Status", "Origin" FROM "${TRACEGRID_BASE_ID}"."${SOURCE_REFERENCE_TABLE}" ORDER BY "__id" LIMIT ${READ_PAGE} OFFSET ${offset}`);
    saved.push(...rows.map(savedRow));
    if (rows.length < READ_PAGE) break;
  }
  return saved;
}

export async function syncSourceReference() {
  const existing = await readSourceReference();
  const plan = sourceReferenceSyncPlan(existing);
  for (let index = 0; index < plan.create.length; index += 20) {
    await createRecords(SOURCE_REFERENCE_TABLE, plan.create.slice(index, index + 20).map(item => ({ fields: recordFields(item, { lastScrub: '', scrubStatus: 'unchecked' }) })));
  }
  const updates = plan.update.flatMap(item => {
    const saved = existing.find(row => row.key === item.key);
    return saved ? [{ id: saved.id, fields: recordFields(item) }] : [];
  });
  for (let index = 0; index < updates.length; index += 20) await updateRecords(SOURCE_REFERENCE_TABLE, updates.slice(index, index + 20));
  for (const id of plan.removeIds) await deleteRecord(SOURCE_REFERENCE_TABLE, id);
  return { count: COMMAND_SOURCE_REFERENCE.length, created: plan.create.length, updated: plan.update.length, removed: plan.removeIds.length, keptDiscovered: existing.filter(row => row.key.startsWith('discovered:')).length };
}

export async function rememberDiscoveredOutlets(text: string, evidence: readonly { url: string; category?: string }[]) {
  if (process.env.NODE_TEST_CONTEXT) return { created: 0 };
  const candidates = outletsToRemember(text, evidence);
  if (!candidates.length) return { created: 0 };
  const existing = await readSourceReference();
  const plan = sourceReferenceSyncPlan(existing, candidates);
  const creating = plan.create.filter(item => !existing.some(row => hostOf(row.url) === hostOf(item.url) && row.country === item.country && row.category === item.category));
  for (let index = 0; index < creating.length; index += 20) {
    await createRecords(SOURCE_REFERENCE_TABLE, creating.slice(index, index + 20).map(item => ({ fields: recordFields(item, { lastScrub: '', scrubStatus: 'unchecked' }) })));
  }
  return { created: creating.length };
}

export async function scrubReferenceUrl(url: string, fetchPage: typeof fetch = safeHomepageFetch): Promise<{ ok: boolean; status: number | null }> {
  try {
    const parsed = publicSourceUrl(url);
    if (blocked(hostOf(parsed.href))) return { ok: false, status: null };
    const response = await fetchPage(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html,text/plain', 'User-Agent': 'TraceGrid/1.0 (source reference check)' } });
    await response.body?.cancel();
    const type = response.headers.get('content-type') ?? '';
    return { ok: response.ok && /text\/html|text\/plain|application\/xhtml/.test(type), status: response.status };
  } catch {
    return { ok: false, status: null };
  }
}

export async function scrubSourceReference(fetchPage: typeof fetch = safeHomepageFetch, limit = 40) {
  const deadline = Date.now() + 30000;
  const rows = await readSourceReference();
  const batch = [...rows].sort((a, b) => a.lastScrub.localeCompare(b.lastScrub)).slice(0, limit);
  const updates: { id: string; fields: Record<string, string> }[] = [];
  for (const row of batch) {
    if (deadline - Date.now() < 9000) break;
    const checked = await scrubReferenceUrl(row.url, fetchPage);
    const at = new Date().toISOString();
    updates.push({ id: row.id, fields: { [fields.lastScrub]: `${at} ${checked.ok ? 'reachable' : 'unreachable'} ${checked.status ?? 'no-status'}`, [fields.scrubStatus]: checked.ok ? 'reachable' : 'unreachable' } });
  }
  for (let index = 0; index < updates.length; index += 20) await updateRecords(SOURCE_REFERENCE_TABLE, updates.slice(index, index + 20));
  return { checked: updates.length, remaining: Math.max(0, rows.length - updates.length) };
}

export { usEquivalentCategory, referenceCategories };
