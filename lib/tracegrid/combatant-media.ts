import { sqlQuery, createRecords, updateRecords } from '@/lib/teable';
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

/** One primary public outlet per priority country. The daily check confirms the homepage still answers. */
export const COMBATANT_MEDIA: MediaSource[] = [
  source('USNORTHCOM', 'United States', 'Associated Press', 'apnews.com', 'US'),
  source('USNORTHCOM', 'Canada', 'CBC News', 'cbc.ca', 'CA'),
  source('USNORTHCOM', 'Mexico', 'El Universal', 'eluniversal.com.mx', 'MX'),
  source('USSOUTHCOM', 'Colombia', 'El Tiempo', 'eltiempo.com', 'CO'),
  source('USSOUTHCOM', 'Venezuela', 'El Nacional', 'elnacional.com', 'VE'),
  source('USSOUTHCOM', 'Brazil', 'Folha de S.Paulo', 'folha.uol.com.br', 'BR'),
  source('USSOUTHCOM', 'Haiti', 'Le Nouvelliste', 'lenouvelliste.com', 'HT'),
  source('USSOUTHCOM', 'Panama', 'La Prensa', 'prensa.com', 'PA'),
  source('USSOUTHCOM', 'Cuba', 'Granma', 'en.granma.cu', 'CU'),
  source('USSOUTHCOM', 'Ecuador', 'El Comercio', 'elcomercio.com', 'EC'),
  source('USSOUTHCOM', 'Peru', 'El Comercio', 'elcomercio.pe', 'PE'),
  source('USSOUTHCOM', 'Argentina', 'Clarín', 'clarin.com', 'AR'),
  source('USSOUTHCOM', 'Chile', 'El Mercurio', 'emol.com', 'CL'),
  source('USEUCOM', 'Ukraine', 'Ukrinform', 'ukrinform.net', 'UA'),
  source('USEUCOM', 'Russia', 'TASS', 'tass.com', 'RU'),
  source('USEUCOM', 'Poland', 'Polish Press Agency', 'pap.pl', 'PL'),
  source('USEUCOM', 'Germany', 'Deutsche Welle', 'dw.com', 'DE'),
  source('USEUCOM', 'United Kingdom', 'BBC', 'bbc.com', 'GB'),
  source('USEUCOM', 'France', 'France 24', 'france24.com', 'FR'),
  source('USEUCOM', 'Estonia', 'ERR', 'err.ee', 'EE'),
  source('USEUCOM', 'Latvia', 'LSM', 'eng.lsm.lv', 'LV'),
  source('USEUCOM', 'Lithuania', 'LRT', 'lrt.lt', 'LT'),
  source('USEUCOM', 'Finland', 'Yle', 'yle.fi', 'FI'),
  source('USEUCOM', 'Sweden', 'SVT', 'svt.se', 'SE'),
  source('USEUCOM', 'Romania', 'Agerpres', 'agerpres.ro', 'RO'),
  source('USEUCOM', 'Turkey', 'Anadolu Agency', 'aa.com.tr', 'TR'),
  source('USEUCOM', 'Norway', 'NRK', 'nrk.no', 'NO'),
  source('USAFRICOM', 'Nigeria', 'Premium Times', 'premiumtimesng.com', 'NG'),
  source('USAFRICOM', 'Kenya', 'Nation', 'nation.africa', 'KE'),
  source('USAFRICOM', 'South Africa', 'News24', 'news24.com', 'ZA'),
  source('USAFRICOM', 'Ethiopia', 'ENA', 'ena.et', 'ET'),
  source('USAFRICOM', 'Somalia', 'Hiiraan', 'hiiraan.com', 'SO'),
  source('USAFRICOM', 'Sudan', 'Sudan Tribune', 'sudantribune.com', 'SD'),
  source('USAFRICOM', 'Libya', 'Libya Observer', 'libyaobserver.ly', 'LY'),
  source('USAFRICOM', 'Mozambique', 'AIM', 'aimnews.org', 'MZ'),
  source('USAFRICOM', 'Ghana', 'Graphic Online', 'graphic.com.gh', 'GH'),
  source('USAFRICOM', 'Democratic Republic of the Congo', 'Radio Okapi', 'radiookapi.net', 'CD'),
  source('USCENTCOM', 'Israel', 'Haaretz', 'haaretz.com', 'IL'),
  source('USCENTCOM', 'Iran', 'IRNA', 'en.irna.ir', 'IR'),
  source('USCENTCOM', 'Iraq', 'Rudaw', 'rudaw.net', 'IQ'),
  source('USCENTCOM', 'Syria', 'SANA', 'sana.sy', 'SY'),
  source('USCENTCOM', 'Yemen', 'Saba', 'saba.ye', 'YE'),
  source('USCENTCOM', 'Saudi Arabia', 'SPA', 'spa.gov.sa', 'SA'),
  source('USCENTCOM', 'Egypt', 'Ahram Online', 'english.ahram.org.eg', 'EG'),
  source('USCENTCOM', 'Jordan', 'Petra', 'petra.gov.jo', 'JO'),
  source('USCENTCOM', 'Lebanon', 'Naharnet', 'naharnet.com', 'LB'),
  source('USCENTCOM', 'United Arab Emirates', 'WAM', 'wam.ae', 'AE'),
  source('USCENTCOM', 'Afghanistan', 'TOLOnews', 'tolonews.com', 'AF'),
  source('USCENTCOM', 'Pakistan', 'Dawn', 'dawn.com', 'PK'),
  source('USCENTCOM', 'Qatar', 'Al Jazeera', 'aljazeera.com', 'QA'),
  source('USINDOPACOM', 'China', 'Xinhua', 'english.news.cn', 'CN'),
  source('USINDOPACOM', 'Taiwan', 'Focus Taiwan', 'focustaiwan.tw', 'TW'),
  source('USINDOPACOM', 'Japan', 'NHK', 'www3.nhk.or.jp', 'JP'),
  source('USINDOPACOM', 'South Korea', 'Yonhap', 'en.yna.co.kr', 'KR'),
  source('USINDOPACOM', 'North Korea', 'KCNA', 'kcna.kp', 'KP'),
  source('USINDOPACOM', 'Philippines', 'Inquirer', 'inquirer.net', 'PH'),
  source('USINDOPACOM', 'India', 'The Hindu', 'thehindu.com', 'IN'),
  source('USINDOPACOM', 'Australia', 'ABC News', 'abc.net.au', 'AU'),
  source('USINDOPACOM', 'Vietnam', 'VnExpress', 'e.vnexpress.net', 'VN'),
  source('USINDOPACOM', 'Indonesia', 'Kompas', 'kompas.com', 'ID'),
  source('USINDOPACOM', 'Thailand', 'Bangkok Post', 'bangkokpost.com', 'TH'),
  source('USINDOPACOM', 'Malaysia', 'Bernama', 'bernama.com', 'MY'),
  source('USINDOPACOM', 'Singapore', 'CNA', 'channelnewsasia.com', 'SG'),
];

const boundary = (value: string) => new RegExp(`(?:^|[^a-z0-9])${value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^a-z0-9]|$)`, 'i');

/** Outlets whose country, command, or name appears in the mission. Functional commands do not invent a country list. */
export function relevantMedia(text: string, sources = COMBATANT_MEDIA): MediaSource[] {
  const haystack = text.toLowerCase();
  return sources.filter(item => [item.country, item.command, item.outlet, item.domain].some(value => value.length > 3 && boundary(value).test(haystack))).slice(0, 12);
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
  monitorAds(monitorId: string): Promise<unknown>;
};

/** Create Google-domain monitors for outlets that do not already have one, without passing the plan limit. */
export async function prepareMediaMonitors(sources: MediaSource[], client: RivalAdsClient, assigned = new Map<string, string>()) {
  const existing = await client.listMonitors();
  const used = new Set(existing.flatMap(item => [item.name.toLowerCase(), item.domain?.toLowerCase() ?? '']));
  let slots = MONITOR_LIMIT - existing.length;
  const created: { key: string; monitorId: string }[] = [];
  const skipped: string[] = [];
  for (const item of sources) {
    if (assigned.has(item.key) || used.has(item.domain.toLowerCase()) || used.has(`${item.outlet} (${item.country})`.toLowerCase())) continue;
    if (slots <= 0) { skipped.push(item.key); continue; }
    const monitor = await client.createMonitor({ name: `${item.outlet} (${item.country})`.slice(0, 100), googleDomain: item.domain, googleRegion: item.region });
    assigned.set(item.key, monitor.id);
    used.add(item.domain.toLowerCase());
    slots -= 1;
    created.push({ key: item.key, monitorId: monitor.id });
  }
  return { created, skipped, remaining: slots, existing: existing.length };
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
  const creating = COMBATANT_MEDIA.filter(item => !saved.has(item.key));
  for (let index = 0; index < creating.length; index += 20) {
    await createRecords(MEDIA_TABLE, creating.slice(index, index + 20).map(item => ({ fields: recordFields(item) })));
  }
  return { count: COMBATANT_MEDIA.length, created: creating.length };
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
