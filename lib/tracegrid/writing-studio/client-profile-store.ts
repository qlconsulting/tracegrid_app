import 'server-only';
import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { requireAuth, getSession } from './auth';
import { studioJournal, studioOwnerKey, StudioStorageConflict } from './journal';
import { emptyProfile, normalizeProfile, type ClientProfileSettings, type ProfileSnapshot } from '@/vendor/writing-studio/lib/client-profile';

export const profileAccount = cache(async () => {
  const user = await getSession();
  return user ? { userId: user.id, key: studioOwnerKey(user.id) } : null;
});
async function scoped(account: string) {
  const user = await requireAuth();
  if (account !== studioOwnerKey(user.id)) throw new Error('Profile access unavailable.');
  return studioJournal();
}
export async function readProfileSnapshot(account: string, revision?: number): Promise<ProfileSnapshot> {
  const journal = await scoped(account);
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0 || revision >= 1_000_000_000)) throw new Error('Invalid profile revision.');
  if (revision === 0) return { revision: 0, savedAt: '', data: emptyProfile() };
  const entry = await journal.read<ClientProfileSettings>('profile', 'preferences', revision);
  return entry ? { revision: entry.revision, savedAt: entry.savedAt, data: normalizeProfile(entry.value) } : { revision: 0, savedAt: '', data: emptyProfile() };
}
export const latestProfile = cache(async (): Promise<ProfileSnapshot | null> => {
  try { const account = await profileAccount(); return account ? await readProfileSnapshot(account.key) : null; } catch { return null; }
});
export class ProfileConflict extends Error {
  constructor(public latest: ProfileSnapshot) { super('Your profile changed in another tab. Your edits are still here.'); }
}
export async function writeProfileSnapshot(account: string, data: ClientProfileSettings, expectedRevision: number): Promise<ProfileSnapshot> {
  const journal = await scoped(account);
  if (JSON.stringify(data).length > 60000) throw new Error('The profile is too large. Shorten some fields or remove suggestions.');
  try {
    const entry = await journal.write('profile', 'preferences', normalizeProfile(data), expectedRevision);
    return { revision: entry.revision, savedAt: entry.savedAt, data: entry.value };
  } catch (error) {
    if (error instanceof StudioStorageConflict) throw new ProfileConflict(await readProfileSnapshot(account));
    throw error;
  }
}
export type ProfileSignal = { fields: string[]; reasons: string[]; topics?: string[] };
export async function recordProfileSignal(account: string, revision: number, signal: ProfileSignal): Promise<void> {
  const snapshot = await readProfileSnapshot(account);
  if (!snapshot.data.calibrationEnabled || !Object.keys(snapshot.data.fields).length || (!signal.fields.length && !signal.reasons.length && !signal.topics?.length)) return;
  await (await scoped(account)).write('signals', randomUUID(), { revision, signal }, 0);
}
export type ProfileCalibration = { references: Array<{ field: string; count: number }>; refreshDue: boolean; reasons: string[] };
export async function readProfileCalibration(account: string, snapshot: ProfileSnapshot): Promise<ProfileCalibration> {
  if (!snapshot.data.calibrationEnabled) return { references: [], refreshDue: false, reasons: [] };
  const entries = await (await scoped(account)).list<{ signal: ProfileSignal }>('signals', 200);
  const counts: Record<string, number> = {}, reasons = new Set<string>();
  const topics: Array<{ at: number; topics: string[] }> = [];
  for (const entry of entries) {
    const value = entry.value.signal;
    for (const field of value.fields || []) counts[field] = (counts[field] || 0) + 1;
    if (new Date(entry.savedAt).getTime() >= new Date(snapshot.savedAt).getTime()) for (const reason of value.reasons || []) reasons.add(reason);
    if (value.topics) topics.push({ at: new Date(entry.savedAt).getTime(), topics: value.topics });
  }
  const latest = topics[0], oldest = topics.at(-1);
  const monitor = Array.isArray(snapshot.data.fields.monitorTopics) ? snapshot.data.fields.monitorTopics.map(value => value.toLowerCase()) : [];
  if (latest && oldest && latest.at >= new Date(snapshot.savedAt).getTime() && latest.at - oldest.at >= 90 * 86400000 && monitor.length && latest.topics.length >= 3 && latest.topics.filter(topic => !monitor.some(term => topic.toLowerCase().includes(term))).length / latest.topics.length >= 0.6) reasons.add('Public topics observed over 90 days may differ from your monitor list.');
  return { references: Object.entries(counts).sort((a,b) => b[1]-a[1]).slice(0,8).map(([field,count]) => ({ field,count })), refreshDue: Boolean(!snapshot.data.refreshDismissed && snapshot.savedAt && Date.now() - new Date(snapshot.savedAt).getTime() >= 90 * 86400000 && reasons.size), reasons: [...reasons].slice(0,3) };
}
