import { sqlQuery, createRecords, updateRecords, deleteRecord } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { pageTransport, publicSourceUrl, resolvePublicSource } from './source-retrieval/url';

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
  source('USEUCOM', 'Ukraine', 'Kyiv Post', 'kyivpost.com', 'UA'), // Replaces Cuba: provider rejected serving region CU.
  source('USEUCOM', 'Ukraine', 'Ukrinform', 'ukrinform.net', 'UA'),
  source('USEUCOM', 'Ukraine', 'Ukrainska Pravda', 'pravda.com.ua', 'UA'),
  source('USEUCOM', 'Ukraine', 'Kyiv Independent', 'kyivindependent.com', 'UA'),
  source('USEUCOM', 'Ukraine', 'Suspilne', 'suspilne.media', 'UA'),
  source('USEUCOM', 'Poland', 'TVN24', 'tvn24.pl', 'PL'), // Replaces a Russia slot: RU rejected.
  source('USEUCOM', 'Poland', 'Onet', 'onet.pl', 'PL'),
  source('USEUCOM', 'Poland', 'Gazeta Wyborcza', 'wyborcza.pl', 'PL'),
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
  source('USCENTCOM', 'Israel', 'Jerusalem Post', 'jpost.com', 'IL'), // Iran serving region IR rejected; advance to Israel.
  source('USCENTCOM', 'Israel', 'i24NEWS', 'i24news.tv', 'IL'),
  source('USCENTCOM', 'Israel', 'Israel Hayom', 'israelhayom.com', 'IL'),
  source('USCENTCOM', 'Israel', 'Israel National News', 'israelnationalnews.com', 'IL'),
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
  source('USINDOPACOM', 'China', 'People\'s Daily', 'people.cn', 'CN'), // Rival Ads canonicalizes en.people.cn to this root domain.
  source('USINDOPACOM', 'China', 'South China Morning Post', 'scmp.com', 'CN'),
  source('USINDOPACOM', 'Taiwan', 'Focus Taiwan', 'focustaiwan.tw', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Taipei Times', 'taipeitimes.com', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Taiwan News', 'taiwannews.com.tw', 'TW'),
  source('USINDOPACOM', 'Taiwan', 'Liberty Times', 'ltn.com.tw', 'TW'),
  source('USINDOPACOM', 'Philippines', 'Rappler', 'rappler.com', 'PH'), // North Korea serving region KP rejected; advance to Philippines.
  source('USINDOPACOM', 'Philippines', 'ABS-CBN News', 'abs-cbn.com', 'PH'),
  source('USINDOPACOM', 'Philippines', 'GMA News', 'gmanetwork.com', 'PH'),
  source('USINDOPACOM', 'Philippines', 'Inquirer', 'inquirer.net', 'PH'),
  source('USINDOPACOM', 'Philippines', 'Philstar', 'philstar.com', 'PH'),
  source('USINDOPACOM', 'Japan', 'NHK', 'www3.nhk.or.jp', 'JP'),
];

const boundary = (value: string) => new RegExp(`(?:^|[^a-z0-9])${value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^a-z0-9]|$)`, 'i');

const ambiguousOutletNames = new Set(['nation', 'punch', 'sana']);
export function namesMediaOutlet(text: string, item: MediaSource): boolean {
  return item.domain.length > 3 && boundary(item.domain).test(text) || item.outlet.length >= 3 && !ambiguousOutletNames.has(item.outlet.toLowerCase()) && boundary(item.outlet).test(text);
}

/** Outlets whose country, command, or explicit outlet name appears in the mission. */
export function relevantMedia(text: string, sources = COMBATANT_MEDIA, limit = 24): MediaSource[] {
  return sources.filter(item => [item.country, item.command].some(value => value.length > 3 && boundary(value).test(text)) || namesMediaOutlet(text, item)).slice(0, limit);
}

export type PageCheck = { key: string; ok: boolean; status: number | null };
export const safeHomepageFetch: typeof fetch = async (input, init) => {
  let url=publicSourceUrl(String(input));const seen=new Set<string>();
  for(let hop=0;hop<=4;hop++){
    if(seen.has(url.href))throw new Error('Homepage redirect loop');seen.add(url.href);await resolvePublicSource(url);
    const transport=pageTransport(url);
    try{const response=await transport.fetch(url.href,{...init,redirect:'manual'});await response.body?.cancel();if([301,302,303,307,308].includes(response.status)){const location=response.headers.get('location');if(!location||hop===4)throw new Error('Homepage redirect limit');url=publicSourceUrl(new URL(location,url).href);continue;}return new Response(null,{status:response.status,headers:response.headers});}finally{await transport.close();}
  }
  throw new Error('Homepage could not be checked');
};
export async function checkOutletPage(item: MediaSource, fetchPage: typeof fetch = safeHomepageFetch): Promise<PageCheck> {
  try {
    const response = await fetchPage(item.homepage, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html,text/plain', 'User-Agent': 'TraceGrid/1.0 (public media check)' } });
    const type = response.headers.get('content-type') ?? '';
    const readable = response.ok && (type.includes('text/html') || type.includes('text/plain') || type.includes('application/xhtml'));
    return { key: item.key, ok: readable, status: response.status };
  } catch {
    return { key: item.key, ok: false, status: null };
  }
}

export type RivalMonitor = { id: string; name: string; domain?: string; channel?: string; regions?: string[]; active?: boolean };
export type RivalAdsClient = {
  workspace?(): Promise<{ id: string; name: string; timezone: string }>;
  activateMonitor?(monitorId: string, region: string): Promise<void>;
  listMonitors(): Promise<RivalMonitor[]>;
  createMonitor(input: { name: string; googleDomain: string; googleRegion: string }): Promise<{ id: string }>;
  deleteMonitor(monitorId: string): Promise<void>;
  monitorAds(monitorId: string): Promise<unknown>;
};

export const monitorName = (item: MediaSource) => `${item.outlet} (${item.country})`.slice(0, 100);
const matches = (item: MediaSource, monitor: RivalMonitor) => monitor.channel === 'GOOGLE' && monitor.domain?.toLowerCase() === item.domain.toLowerCase();

export function mediaMonitorPlan(sources: MediaSource[], existing: RivalMonitor[]) {
  if (sources.length !== MONITOR_LIMIT || new Set(sources.map(item=>item.key)).size !== MONITOR_LIMIT || sources.some(item=>!COMBATANT_MEDIA.some(approved=>Object.entries(approved).every(([key,value])=>item[key as keyof MediaSource]===value)))) throw new Error('Sync the exact 77 approved outlets before changing monitors.');
  const kept = new Map<string, RivalMonitor>();
  const retired: RivalMonitor[] = [];
  for (const monitor of existing) {
    const item = sources.find(source => matches(source, monitor));
    if (!item || kept.has(item.key)) retired.push(monitor); else kept.set(item.key, monitor);
  }
  return { kept, retired, missing: sources.filter(item=>!kept.has(item.key)), inactive: [...kept.entries()].filter(([key,monitor])=>monitor.active === false || !monitor.regions?.includes(sources.find(item=>item.key===key)!.region)) };
}

/** Bounded activation batches; confirmed IDs are saved before the next external change. */
export async function prepareMediaMonitors(sources: MediaSource[], client: RivalAdsClient, assigned = new Map<string, string>(), persist = saveMonitorIds) {
  const existing = await client.listMonitors();
  const plan = mediaMonitorPlan(sources, existing);
  const known = [...plan.kept.entries()].map(([key, monitor])=>({key, monitorId:monitor.id}));
  await persist(known);
  for(const item of known)assigned.set(item.key,item.monitorId);
  const retired: {id:string;name:string}[] = [], created: {key:string;monitorId:string}[] = [], activated: string[] = [];
  let budget=8, count=existing.length;
  for(const [key,monitor] of plan.inactive){if(budget<=0)break;if(!client.activateMonitor)throw new Error('Monitor activation is unavailable.');await client.activateMonitor(monitor.id,sources.find(item=>item.key===key)!.region);activated.push(monitor.id);assigned.set(key,monitor.id);budget--;}
  const retiring=[...plan.retired];
  for(const item of plan.missing){
    if(budget<=0)break;
    while(count>=MONITOR_LIMIT&&retiring.length&&budget>0){const monitor=retiring.shift()!;await client.deleteMonitor(monitor.id);retired.push({id:monitor.id,name:monitor.name});count--;budget--;}
    if(budget<=0||count>=MONITOR_LIMIT)break;
    const monitor=await client.createMonitor({name:monitorName(item),googleDomain:item.domain,googleRegion:item.region});const saved={key:item.key,monitorId:monitor.id};await persist([saved]);assigned.set(item.key,monitor.id);created.push(saved);budget--;count++;
  }
  if(created.length===plan.missing.length){for(const monitor of retiring){if(budget<=0)break;await client.deleteMonitor(monitor.id);retired.push({id:monitor.id,name:monitor.name});budget--;}}
  const remainingChanges=plan.retired.length-retired.length+plan.inactive.length-activated.length+plan.missing.length-created.length;
  return {created,retired,activated,remainingChanges,complete:remainingChanges===0,matched:plan.kept.size+created.length};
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
export async function reviewCombatantMedia(client?: RivalAdsClient, fetchPage: typeof fetch = safeHomepageFetch) {
  if(!client)throw new Error('Rival Ads must be configured before daily review.');
  const rows = await readCombatantMedia();
  const batch = [...rows].sort((a, b) => a.pageCheck.localeCompare(b.pageCheck)).slice(0, DAILY_BATCH);
  const checks = await Promise.all(batch.map(item => checkOutletPage(item, fetchPage)));
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Source_Key" FROM "${TRACEGRID_BASE_ID}"."${MEDIA_TABLE}" LIMIT 200`);
  const ids = new Map(existing.rows.map(row => [String(row.Source_Key), String(row.__id)]));
  const ads = new Map<string, string>();
  if (client) {
    for (const item of batch.filter(row => row.monitorId)) {
      try { ads.set(item.key, JSON.stringify({checkedAt:new Date().toISOString(),...await client.monitorAds(item.monitorId) as object})); }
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
