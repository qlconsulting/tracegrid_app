import { sqlQuery, createRecords, updateRecords, deleteRecord } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';

/** Geographic commands with a published country focus. Functional commands have no separate country list. */
export const COMBATANT_COMMANDS = ['USNORTHCOM', 'USSOUTHCOM', 'USEUCOM', 'USAFRICOM', 'USCENTCOM', 'USINDOPACOM'] as const;
export const MONITOR_LIMIT = 77;
export const MEDIA_TABLE = 'tblcrgK1sk5tjJEqxLN';
const fields = {
  key: 'fldjBVBWrBafhd2J8VN',
  command: 'fldZE2SeYWj89xAm8fl',
  country: 'fldSNEGKsSmUQmBQi6v',
  outlet: 'fld1u95wvhBOIRXbQ9R',
  domain: 'fld3EtcY40oPS0TSIgc',
  region: 'fldylQK0y2uvtDo9xr2',
  homepage: 'fldZBLfFestNw3lnRxb',
  monitorId: 'fldFgBn8UjkYEwfs2VM',
  pageCheck: 'fldBaCBg67O3yrrNXmJ',
  adActivity: 'fldida98DyHfXkc8uBf',
} as const;

export type MediaSource = {
  key: string;
  command: typeof COMBATANT_COMMANDS[number];
  country: string;
  outlet: string;
  domain: string;
  region: string;
  homepage: string;
};

const source = (command: MediaSource['command'], country: string, outlet: string, domain: string, region: string): MediaSource => ({
  key: `${command}:${country}:${domain}`.slice(0, 200),
  command, country, outlet, domain, region, homepage: `https://${domain}/`,
});

/** Seventy-seven outlets, one per plan slot. Homeland, the Western Hemisphere, and China get more outlets than Europe, the Middle East, or Africa. Within a command the first country gets the most. */
export const COMBATANT_MEDIA: MediaSource[] = [
  source('USNORTHCOM', 'United States', 'Associated Press', 'apnews.com', 'US'),
  source('USNORTHCOM', 'United States', 'Reuters', 'reuters.com', 'US'),
  source('USNORTHCOM', 'United States', 'New York Times', 'nytimes.com', 'US'),
  source('USNORTHCOM', 'United States', 'Washington Post', 'washingtonpost.com', 'US'),
  source('USNORTHCOM', 'United States', 'Wall Street Journal', 'wsj.com', 'US'),
  source('USNORTHCOM', 'United States', 'CNN', 'cnn.com', 'US'),
  source('USNORTHCOM', 'Mexico', 'El Universal', 'eluniversal.com.mx', 'MX'),
  source('USNORTHCOM', 'Mexico', 'Reforma', 'reforma.com', 'MX'),
  source('USNORTHCOM', 'Mexico', 'Milenio', 'milenio.com', 'MX'),
  source('USNORTHCOM', 'Mexico', 'La Jornada', 'jornada.com.mx', 'MX'),
  source('USNORTHCOM', 'Canada', 'CBC News', 'cbc.ca', 'CA'),
  source('USNORTHCOM', 'Canada', 'The Globe and Mail', 'theglobeandmail.com', 'CA'),
  source('USNORTHCOM', 'Canada', 'CTV News', 'ctvnews.ca', 'CA'),
  source('USNORTHCOM', 'Bahamas', 'The Nassau Guardian', 'thenassauguardian.com', 'BS'),
  source('USNORTHCOM', 'Bahamas', 'The Tribune', 'tribune242.com', 'BS'),
  source('USNORTHCOM', 'Greenland', 'Sermitsiaq', 'sermitsiaq.ag', 'GL'),
  source('USSOUTHCOM', 'Venezuela', 'El Nacional', 'elnacional.com', 'VE'),
  source('USSOUTHCOM', 'Venezuela', 'Efecto Cocuyo', 'efectococuyo.com', 'VE'),
  source('USSOUTHCOM', 'Venezuela', 'Tal Cual', 'talcualdigital.com', 'VE'),
  source('USSOUTHCOM', 'Venezuela', 'Armando Info', 'armando.info', 'VE'),
  source('USSOUTHCOM', 'Venezuela', 'El Pitazo', 'elpitazo.net', 'VE'),
  source('USSOUTHCOM', 'Haiti', 'Le Nouvelliste', 'lenouvelliste.com', 'HT'),
  source('USSOUTHCOM', 'Haiti', 'Haiti Libre', 'haitilibre.com', 'HT'),
  source('USSOUTHCOM', 'Haiti', 'AlterPresse', 'alterpresse.org', 'HT'),
  source('USSOUTHCOM', 'Colombia', 'El Tiempo', 'eltiempo.com', 'CO'),
  source('USSOUTHCOM', 'Colombia', 'El Espectador', 'elespectador.com', 'CO'),
  source('USSOUTHCOM', 'Colombia', 'Semana', 'semana.com', 'CO'),
  source('USSOUTHCOM', 'Panama', 'La Prensa', 'prensa.com', 'PA'),
  source('USSOUTHCOM', 'Panama', 'La Estrella', 'laestrella.com.pa', 'PA'),
  source('USSOUTHCOM', 'Cuba', 'Granma', 'en.granma.cu', 'CU'),
  source('USEUCOM', 'Ukraine', 'Ukrinform', 'ukrinform.net', 'UA'),
  source('USEUCOM', 'Ukraine', 'Ukrainska Pravda', 'pravda.com.ua', 'UA'),
  source('USEUCOM', 'Ukraine', 'Kyiv Independent', 'kyivindependent.com', 'UA'),
  source('USEUCOM', 'Ukraine', 'Suspilne', 'suspilne.media', 'UA'),
  source('USEUCOM', 'Russia', 'TASS', 'tass.com', 'RU'),
  source('USEUCOM', 'Russia', 'Meduza', 'meduza.io', 'RU'),
  source('USEUCOM', 'Russia', 'RIA Novosti', 'ria.ru', 'RU'),
  source('USEUCOM', 'Poland', 'Polish Press Agency', 'pap.pl', 'PL'),
  source('USEUCOM', 'Poland', 'Rzeczpospolita', 'rp.pl', 'PL'),
  source('USEUCOM', 'Germany', 'Deutsche Welle', 'dw.com', 'DE'),
  source('USEUCOM', 'Germany', 'Der Spiegel', 'spiegel.de', 'DE'),
  source('USEUCOM', 'United Kingdom', 'BBC', 'bbc.com', 'GB'),
  source('USAFRICOM', 'Somalia', 'Hiiraan', 'hiiraan.com', 'SO'),
  source('USAFRICOM', 'Somalia', 'Garowe Online', 'garoweonline.com', 'SO'),
  source('USAFRICOM', 'Somalia', 'Radio Ergo', 'radioergo.org', 'SO'),
  source('USAFRICOM', 'Nigeria', 'Premium Times', 'premiumtimesng.com', 'NG'),
  source('USAFRICOM', 'Nigeria', 'Punch', 'punchng.com', 'NG'),
  source('USAFRICOM', 'Libya', 'Libya Observer', 'libyaobserver.ly', 'LY'),
  source('USAFRICOM', 'Sudan', 'Sudan Tribune', 'sudantribune.com', 'SD'),
  source('USAFRICOM', 'Kenya', 'Nation', 'nation.africa', 'KE'),
  source('USCENTCOM', 'Iran', 'IRNA', 'en.irna.ir', 'IR'),
  source('USCENTCOM', 'Iran', 'Tehran Times', 'tehrantimes.com', 'IR'),
  source('USCENTCOM', 'Iran', 'Iran International', 'iranintl.com', 'IR'),
  source('USCENTCOM', 'Iran', 'ISNA', 'isna.ir', 'IR'),
  source('USCENTCOM', 'Israel', 'Haaretz', 'haaretz.com', 'IL'),
  source('USCENTCOM', 'Israel', 'Times of Israel', 'timesofisrael.com', 'IL'),
  source('USCENTCOM', 'Israel', 'Ynet', 'ynetnews.com', 'IL'),
  source('USCENTCOM', 'Yemen', 'Saba', 'saba.ye', 'YE'),
  source('USCENTCOM', 'Yemen', 'Al-Masdar Online', 'almasdaronline.com', 'YE'),
  source('USCENTCOM', 'Iraq', 'Rudaw', 'rudaw.net', 'IQ'),
  source('USCENTCOM', 'Syria', 'SANA', 'sana.sy', 'SY'),
  source('USINDOPACOM', 'China', 'Xinhua', 'english.news.cn', 'CN'),
  source('USINDOPACOM', 'China', 'Global Times', 'globaltimes.cn', 'CN'),
  source('USINDOPACOM', 'China', 'CGTN', 'cgtn.com', 'CN'),
  source('USINDOPACOM', 'China', 'China Daily', 'chinadaily.com.cn', 'CN'),
  source('USINDOPACOM', 'China', 'People\'s Daily', 'en.people.cn', 'CN'),
  source('USINDOPACOM', 'China', 'South China Morning Post', 'scmp.com', 'CN'),
  source('USINDOPACOM', 'Taiwan', 'Focus Taiwan', 'focustaiwan.tw', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Taipei Times', 'taipeitimes.com', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Taiwan News', 'taiwannews.com.tw', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Liberty Times', 'ltn.com.tw', 'TW'),
  source('USINDOPACOM', 'North Korea', 'KCNA', 'kcna.kp', 'KP'),
  source('USINDOPACOM', 'North Korea', 'Rodong Sinmun', 'rodong.rep.kp', 'KP'),
  source('USINDOPACOM', 'North Korea', 'Uriminzokkiri', 'uriminzokkiri.com', 'KP'),
  source('USINDOPACOM', 'Philippines', 'Inquirer', 'inquirer.net', 'PH'),
  source('USINDOPACOM', 'Philippines', 'Philstar', 'philstar.com', 'PH'),
  source('USINDOPACOM', 'Japan', 'NHK', 'www3.nhk.or.jp', 'JP'),
];

const boundary = (value: string) => new RegExp(`(?:^|[^a-z0-9])${value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^a-z0-9]|$)`, 'i');

/** Outlets whose country, command, or name appears in the mission. Functional commands do not invent a country list. */
export function relevantMedia(text: string, sources = COMBATANT_MEDIA): MediaSource[] {
  const haystack = text.toLowerCase();
  return sources.filter(item => [item.country, item.command, item.outlet, item.domain].some(value => value.length > 3 && boundary(value).test(haystack))).slice(0, 24);
}

export type PageCheck = { key: string; ok: boolean; status: number | null };
export async function checkOutletPage(item: MediaSource, fetchPage: typeof fetch = fetch): Promise<PageCheck> {
  try {
    const response = await fetchPage(item.homepage, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html,text/plain', 'User-Agent': 'TraceGrid/1.0 (public media check)' } });
    const type = response.headers.get('content-type') ?? '';
    const readable = response.ok && (type.includes('text/html') || type.includes('text/plain') || type.includes('application/xhtml'));
    return { key: item.key, ok: readable, status: response.status };
  } catch {
    return { key: item.key, ok: false, status: null };
  }
}

export type RivalMonitor = { id: string; name: string; domain?: string };
export type RivalAdsClient = {
  listMonitors(): Promise<RivalMonitor[]>;
  createMonitor(input: { name: string; googleDomain: string; googleRegion: string }): Promise<{ id: string }>;
  deleteMonitor(monitorId: string): Promise<void>;
  monitorAds(monitorId: string): Promise<unknown>;
};

export const monitorName = (item: MediaSource) => `${item.outlet} (${item.country})`.slice(0, 100);
const matches = (item: MediaSource, monitor: RivalMonitor) => monitor.domain?.toLowerCase() === item.domain.toLowerCase() || monitor.name.toLowerCase() === monitorName(item).toLowerCase();

/** Fill every plan slot from the current priority list, and remove monitors that are no longer on it. */
export async function prepareMediaMonitors(sources: MediaSource[], client: RivalAdsClient, assigned = new Map<string, string>()) {
  const desired = sources.slice(0, MONITOR_LIMIT);
  const existing = await client.listMonitors();
  const retired: { id: string; name: string }[] = [];
  const cleared = [...assigned.keys()].filter(key => !desired.some(item => item.key === key));
  for (const key of cleared) assigned.delete(key);
  for (const monitor of existing) {
    if (desired.some(item => matches(item, monitor))) continue;
    await client.deleteMonitor(monitor.id);
    retired.push({ id: monitor.id, name: monitor.name });
  }
  const kept = existing.filter(monitor => desired.some(item => matches(item, monitor)));
  const created: { key: string; monitorId: string }[] = [];
  for (const item of desired) {
    const found = kept.find(monitor => matches(item, monitor));
    if (found) { assigned.set(item.key, found.id); continue; }
    const monitor = await client.createMonitor({ name: monitorName(item), googleDomain: item.domain, googleRegion: item.region });
    assigned.set(item.key, monitor.id);
    created.push({ key: item.key, monitorId: monitor.id });
  }
  return { created, retired, cleared, remaining: MONITOR_LIMIT - (kept.length + created.length) };
}

export async function saveMonitorIds(created: { key: string; monitorId: string }[]) {
  if (!created.length) return;
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Source_Key" FROM "${TRACEGRID_BASE_ID}"."${MEDIA_TABLE}" LIMIT 200`);
  const ids = new Map(existing.rows.map(row => [String(row.Source_Key), String(row.__id)]));
  const updates = created.flatMap(item => { const id = ids.get(item.key); return id ? [{ id, fields: { [fields.monitorId]: item.monitorId } }] : []; });
  if (updates.length) await updateRecords(MEDIA_TABLE, updates);
}

const recordFields = (item: MediaSource, extra: { monitorId?: string; pageCheck?: string; adActivity?: string } = {}) => ({
  [fields.key]: item.key,
  [fields.command]: item.command,
  [fields.country]: item.country,
  [fields.outlet]: item.outlet,
  [fields.domain]: item.domain,
  [fields.region]: item.region,
  [fields.homepage]: item.homepage,
  [fields.monitorId]: extra.monitorId ?? '',
  [fields.pageCheck]: extra.pageCheck ?? '',
  [fields.adActivity]: extra.adActivity ?? '',
});

export async function syncCombatantMedia() {
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Source_Key" FROM "${TRACEGRID_BASE_ID}"."${MEDIA_TABLE}" LIMIT 200`);
  const saved = new Map(existing.rows.map(row => [String(row.Source_Key), String(row.__id)]));
  const current = new Set(COMBATANT_MEDIA.map(item => item.key));
  const creating = COMBATANT_MEDIA.filter(item => !saved.has(item.key));
  const stale = [...saved.entries()].filter(([key]) => !current.has(key)).map(([, id]) => id);
  for (let index = 0; index < creating.length; index += 20) {
    await createRecords(MEDIA_TABLE, creating.slice(index, index + 20).map(item => ({ fields: recordFields(item) })));
  }
  for (const id of stale) await deleteRecord(MEDIA_TABLE, id);
  return { count: COMBATANT_MEDIA.length, created: creating.length, removed: stale.length };
}

export async function readCombatantMedia(): Promise<Array<MediaSource & { monitorId: string; pageCheck: string; adActivity: string }>> {
  const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Source_Key", "Command", "Country", "Outlet", "Domain", "Region", "Homepage", "Monitor_ID", "Page_Check", "Ad_Activity" FROM "${TRACEGRID_BASE_ID}"."${MEDIA_TABLE}" LIMIT 200`);
  return rows.flatMap(row => {
    const command = row.Command;
    if (!COMBATANT_COMMANDS.includes(command as MediaSource['command'])) return [];
    return [{
      key: String(row.Source_Key), command: command as MediaSource['command'], country: String(row.Country ?? ''), outlet: String(row.Outlet ?? ''),
      domain: String(row.Domain ?? ''), region: String(row.Region ?? ''), homepage: String(row.Homepage ?? ''),
      monitorId: String(row.Monitor_ID ?? ''), pageCheck: String(row.Page_Check ?? ''), adActivity: String(row.Ad_Activity ?? ''),
    }];
  });
}

const DAILY_BATCH = 8;

/** Check a small batch of homepages, then read Rival Ads movement for outlets that already have a monitor. */
export async function reviewCombatantMedia(client?: RivalAdsClient, fetchPage: typeof fetch = fetch) {
  const rows = await readCombatantMedia();
  const batch = [...rows].sort((a, b) => a.pageCheck.localeCompare(b.pageCheck)).slice(0, DAILY_BATCH);
  const checks = await Promise.all(batch.map(item => checkOutletPage(item, fetchPage)));
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Source_Key" FROM "${TRACEGRID_BASE_ID}"."${MEDIA_TABLE}" LIMIT 200`);
  const ids = new Map(existing.rows.map(row => [String(row.Source_Key), String(row.__id)]));
  const ads = new Map<string, string>();
  if (client) {
    for (const item of batch.filter(row => row.monitorId)) {
      try { ads.set(item.key, JSON.stringify(await client.monitorAds(item.monitorId)).slice(0, 2000)); }
      catch { ads.set(item.key, 'Rival Ads ad movement could not be read.'); }
    }
  }
  const checkedAt = new Date().toISOString();
  const updates = checks.flatMap(check => {
    const id = ids.get(check.key);
    const item = rows.find(row => row.key === check.key);
    if (!id || !item) return [];
    return [{ id, fields: { [fields.pageCheck]: `${checkedAt} ${check.ok ? 'reachable' : 'unreachable'} ${check.status ?? 'no-status'}`, ...(ads.has(check.key) ? { [fields.adActivity]: ads.get(check.key)! } : {}) } }];
  });
  if (updates.length) await updateRecords(MEDIA_TABLE, updates);
  return { checked: checks, ads: ads.size };
}
