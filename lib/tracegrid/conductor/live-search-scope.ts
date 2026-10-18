import type { XaiLiveSearchOptions } from '../agents/provider-clients';

/**
 * Map a mission's search scope to Grok Live Search scope, per run. The uniform default is broad live X; when the
 * mission names a date window or X profile targets, this narrows the X pull to exactly that window and those handles
 * so a Grok (xAI) collector reads only in-scope posts. Pure and defensive: anything malformed is dropped, never passed
 * through, and the result is validated again downstream by xaiLiveSearchParameters().
 *
 * Only the fields that exist on a conductor searchScope are read, so the input is a minimal structural type:
 *  - start/end: the mission date window (date or ISO datetime; only the YYYY-MM-DD part is used).
 *  - targets: search-target hints; the X handle targets are the `social-url` entries that point at x.com / twitter.com.
 */
export type MissionSearchScope = {
  start?: string;
  end?: string;
  targets?: readonly { kind?: string; value?: string }[];
};

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})/;
const X_HOST = /^(?:.*\.)?(?:x|twitter)\.com$/i;
const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const RESERVED = new Set(['i', 'home', 'search', 's', 'hashtag', 'explore', 'messages', 'notifications', 'settings']);

/** The YYYY-MM-DD part of a date or ISO datetime, or undefined when there is none. */
function dateOnly(value?: string): string | undefined {
  const match = value?.match(DATE_PREFIX);
  return match ? match[1] : undefined;
}

/**
 * xAI `to_date` is exclusive (posts up to, but not including, it). A mission end date is inclusive, so advance one day
 * (UTC, rollover-safe) to include the end day itself. Matches xAI's own "single day → set to_date to the day after" rule.
 */
function exclusiveEnd(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/** The X handle from a social-profile URL, or undefined when the URL is not an X profile. */
function xHandle(value: string): string | undefined {
  let url: URL;
  try { url = new URL(value); } catch { return undefined; }
  if (!X_HOST.test(url.hostname)) return undefined;
  const first = url.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '');
  if (!first || RESERVED.has(first.toLowerCase())) return undefined;
  return X_HANDLE.test(first) ? first : undefined;
}

export function missionXaiLiveSearch(scope?: MissionSearchScope): XaiLiveSearchOptions {
  const options: XaiLiveSearchOptions = {};
  const from = dateOnly(scope?.start);
  const end = dateOnly(scope?.end);
  if (from) options.fromDate = from;
  if (end) options.toDate = exclusiveEnd(end);
  const handles = [...new Set(
    (scope?.targets ?? [])
      .filter(target => target.kind === 'social-url' && typeof target.value === 'string')
      .map(target => xHandle(target.value as string))
      .filter((handle): handle is string => Boolean(handle)),
  )].slice(0, 20);
  if (handles.length) options.includedHandles = handles;
  return options;
}
