import 'server-only';
import { leadingAutomationTable } from './automation-declaration';
import { COMBATANT_MEDIA, MEDIA_TABLE, readCombatantMedia, relevantMedia, namesMediaOutlet, type MediaSource } from './combatant-media';

type SavedMedia = Awaited<ReturnType<typeof readCombatantMedia>>;
export type MissionMediaScope = {
  phase: string;
  missionText: string;
  objective?: string;
  task: string;
  payload?: unknown;
};
const executionPhases = new Set(['plan', 'arguments', 'validate', 'consolidate']);
const mediaPurpose = /\b(?:media|news|narratives?|influence|propaganda|disinformation|misinformation|journalism|information[ -]environment|public[ -]messaging|geopolitical|political|country\s+(?:assessment|analysis|profile|briefing|overview))\b/i;
const concernsMedia = (text: string) => mediaPurpose.test(text) || leadingAutomationTable(text) === 'combatant-media' || COMBATANT_MEDIA.some(item => namesMediaOutlet(text, item));

/** A country mention alone is not enough; collection must also match this exact task. */
export function missionMediaCandidates(scope: MissionMediaScope): MediaSource[] {
  if (!executionPhases.has(scope.phase)) return [];
  const mission = `${scope.missionText}\n${scope.objective ?? ''}`;
  if (!concernsMedia(mission)) return [];
  const candidates = relevantMedia(mission, COMBATANT_MEDIA, COMBATANT_MEDIA.length);
  const taskValue = (scope.payload as { task?: { task?: unknown } } | undefined)?.task?.task;
  const task = scope.phase === 'arguments' ? typeof taskValue === 'string' ? taskValue : '' : scope.task;
  const namedTaskOutlets = COMBATANT_MEDIA.filter(item => namesMediaOutlet(task, item));
  const taskMatches = namedTaskOutlets.length ? namedTaskOutlets : relevantMedia(task, COMBATANT_MEDIA, COMBATANT_MEDIA.length);
  if (scope.phase === 'arguments' && (!concernsMedia(task) || !taskMatches.length)) return [];
  return (taskMatches.length ? candidates.filter(item => taskMatches.some(match => match.key === item.key)) : candidates).slice(0, 24);
}

let cached: { expires: number; rows: Promise<SavedMedia> } | undefined;
async function savedMedia(): Promise<SavedMedia> {
  if (cached && cached.expires > Date.now()) return cached.rows;
  const rows = readCombatantMedia();
  const entry = { expires: Date.now() + 60_000, rows };
  cached = entry;
  try { return await rows; }
  catch (error) { if (cached === entry) cached = undefined; throw error; }
}
const date = (value: unknown) => typeof value === 'string' && value.length <= 40 && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
function pageSnapshot(value: string) {
  const [timestamp, state, status] = value.trim().split(/\s+/);
  const checkedAt = date(timestamp);
  return { checkedAt, status: checkedAt && ['reachable', 'unreachable'].includes(state) ? state : 'not-confirmed', httpStatus: /^[1-5]\d{2}$/.test(status ?? '') ? Number(status) : null };
}
function adSnapshot(value: string) {
  // Keep only the provider's bounded, typed movement summary. Table text is not agent instructions.
  if (!value) return { status: 'not-reviewed' };
  try {
    if (value.length > 8_000) return { status: 'unavailable' };
    const note = JSON.parse(value);
    const checkedAt = date(note?.checkedAt);
    if (note?.status === 'unavailable' || note?.period !== 'day') return { status: 'unavailable', checkedAt };
    return {
      status: 'provider-reported', checkedAt, period: 'day', periodStart: date(note.periodStart), periodEnd: date(note.periodEnd),
      sourcePartial: typeof note.sourcePartial === 'boolean' ? note.sourcePartial : null,
      started: count(note.started), stopped: count(note.stopped), continued: count(note.continued),
      totals: { active: count(note.totals?.active), allTime: count(note.totals?.allTime), allLocations: count(note.totals?.allLocations) },
    };
  } catch { return { status: 'unavailable' }; }
}
export type MissionMediaActivity = Pick<MediaSource, 'key' | 'command' | 'country' | 'outlet' | 'domain' | 'homepage'> & {
  tableId: string;
  pageCheck: ReturnType<typeof pageSnapshot>;
  adActivity: ReturnType<typeof adSnapshot>;
  use: string;
};
export type MissionMediaContext = { mediaActivity?: MissionMediaActivity[]; mediaActivityStatus?: 'available' | 'unavailable' };

/** Read saved maintenance results only; mission execution never calls Rival Ads or the daily job. */
export async function missionMediaContext(scope: MissionMediaScope, readRows: () => Promise<SavedMedia> = savedMedia): Promise<MissionMediaContext> {
  const candidates = missionMediaCandidates(scope);
  if (!candidates.length) return {};
  let rows: SavedMedia;
  try { rows = await readRows(); }
  catch { return { mediaActivityStatus: 'unavailable' }; }
  return {
    mediaActivityStatus: 'available',
    mediaActivity: candidates.flatMap(item => {
      const row = rows.find(row => row.key === item.key && row.domain === item.domain && row.region === item.region);
      if (!row) return [];
      return [{
        key: item.key, command: item.command, country: item.country, outlet: item.outlet, domain: item.domain, homepage: item.homepage,
        tableId: MEDIA_TABLE, pageCheck: pageSnapshot(row.pageCheck), adActivity: adSnapshot(row.adActivity),
        use: 'Optional context from daily maintenance. Reference only when relevant to the current mission and assigned task. These checks and ad counts are unverified leads, not claim evidence, attribution, or mission completion. Respect the recorded dates, requested time window and normal collection/validation requirements.',
      }];
    }),
  };
}
