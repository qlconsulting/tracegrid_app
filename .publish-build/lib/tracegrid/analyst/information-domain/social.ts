import type { InformationSource } from './contract';

/*
 * Social detail counted from what the run collected: the platform and account of each post, the hashtags and accounts
 * posts mention, and where a claim was seen. Counts describe this run's sample, never platform-wide volume.
 */

const PLATFORMS: readonly [RegExp, string][] = [
  [/(?:^|\.)(?:x|twitter)\.com$/, 'X'], [/(?:^|\.)t\.me$|(?:^|\.)telegram\.(?:org|me)$/, 'Telegram'], [/(?:^|\.)tiktok\.com$/, 'TikTok'],
  [/(?:^|\.)instagram\.com$/, 'Instagram'], [/(?:^|\.)(?:youtube\.com|youtu\.be)$/, 'YouTube'], [/(?:^|\.)reddit\.com$/, 'Reddit'],
  [/(?:^|\.)linkedin\.com$/, 'LinkedIn'], [/(?:^|\.)(?:facebook\.com|fb\.watch)$/, 'Facebook'], [/(?:^|\.)threads\.(?:net|com)$/, 'Threads'],
  [/(?:^|\.)bsky\.app$/, 'Bluesky'], [/(?:^|\.)truthsocial\.com$/, 'Truth Social'], [/(?:^|\.)vk\.com$/, 'VK'], [/(?:^|\.)weibo\.(?:com|cn)$/, 'Weibo'],
  [/(?:^|\.)rumble\.com$/, 'Rumble'], [/(?:^|\.)gab\.com$/, 'Gab'], [/(?:^|\.)pinterest\.[a-z.]+$/, 'Pinterest'],
  // Mirrors, viewers and unrolls of posts are the posts themselves.
  [/(?:^|\.)(?:xcancel\.com|nitter\.[a-z.]+|vxtwitter\.com|fxtwitter\.com|fixupx\.com|fixvx\.com|twstalker\.com|threadreaderapp\.com)$|^nitter\./, 'X'],
  [/(?:^|\.)telegra\.ph$|(?:^|\.)tgstat\.[a-z]+$/, 'Telegram'], [/(?:^|\.)(?:mastodon|mstdn)\.[a-z.]+$/, 'Mastodon'],
];
const host = (url: string) => { try { return new URL(url).hostname.toLowerCase().replace(/^(?:www|m|mobile|old)\./, ''); } catch { return ''; } };
const socialPlatform = (url: string) => PLATFORMS.find(([pattern]) => pattern.test(host(url)))?.[1];
/**
 * A social media post: collected by the Signal Monitor, or a link on a social platform however it was found (a search
 * result, a check, a page the analyst named). A post never confirms or refutes a claim.
 */
export const isPost = (source: InformationSource) => source.conduit === 'signal-monitor' || (source.conduit !== 'reference-directory' && Boolean(socialPlatform(source.url)));

/** The platform a post was published on; for other sources, the kind of source. */
export function platformOf(source: InformationSource): string {
  if (!isPost(source)) return source.conduit === 'reference-directory' ? 'Official document' : source.conduit === 'news-index' ? 'News' : 'Web';
  const name = socialPlatform(source.url);
  if (name) return name;
  const tag = /\(([^()]+)\)\s*$/.exec(source.publisher)?.[1] ?? source.provider.split('·')[1]?.trim();
  return tag ? `${tag[0].toUpperCase()}${tag.slice(1)}` : 'Social';
}

/** What a post's account reads as when neither its publisher nor its link names one. */
export const UNKNOWN_ACCOUNT = 'Unknown account';
/** The account that posted, as the platform names it; for other sources, the outlet. */
export function accountOf(source: InformationSource): string {
  if (!isPost(source)) return source.publisher || host(source.url) || 'Unknown outlet';
  const named = source.publisher.replace(/\s*\([^()]*\)\s*$/, '').trim();
  // A publisher that is only the platform's name or its web address names no account.
  const site = /^(?:www\.)?[\w-]+(?:\.[\w-]+)+$/i.test(named);
  if (named && !site && named.toLowerCase() !== platformOf(source).toLowerCase()) return named;
  try {
    const url = new URL(source.url), [first = '', second = ''] = url.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
    const at = (name: string) => /^@?[\w.-]{1,64}$/.test(name) ? `@${name.replace(/^@/, '')}` : '';
    if (/(?:x|twitter)\.com$|t\.me$/.test(url.hostname) && !['i', 'home', 'search', 's'].includes(first) && at(first)) return at(first);
    if (/(?:tiktok\.com|youtube\.com|threads\.(?:net|com))$/.test(url.hostname) && first.startsWith('@') && at(first)) return at(first);
    if (/instagram\.com$/.test(url.hostname) && !['p', 'reel', 'reels', 'stories', 'explore', 'tv'].includes(first) && at(first)) return at(first);
    if (/bsky\.app$/.test(url.hostname) && first === 'profile' && at(second)) return at(second);
    if (/reddit\.com$/.test(url.hostname) && (first === 'r' || first === 'u' || first === 'user') && /^[\w-]{2,64}$/.test(second)) return `${first === 'r' ? 'r' : 'u'}/${second}`;
  } catch { /* fall through */ }
  return UNKNOWN_ACCOUNT;
}

/** The account a link names, written as words ("@presstv on X"), or null when the link names no account on a social platform. */
export function nameOfLink(url: string): string | null {
  const platform = socialPlatform(url);
  if (!platform) return null;
  const account = accountOf({ id: '', url, title: '', publisher: '', publishedAt: null, conduit: 'browser-collector', provider: '' } as InformationSource);
  return account === UNKNOWN_ACCOUNT ? null : `${account} on ${platform}`;
}

const postText = (source: InformationSource) => `${source.title} ${source.snippet ?? ''}`;
export const hashtagsIn = (value: string) => [...new Set([...value.matchAll(/(?:^|[^\p{L}\p{N}_&#])#([\p{L}\p{N}_]{2,100})/gu)].map(match => `#${match[1]}`))];
export const mentionsIn = (value: string) => [...new Set([...value.matchAll(/(?:^|[^\w@.])@([A-Za-z0-9_](?:[A-Za-z0-9_.]{0,48}[A-Za-z0-9_])?)/g)].map(match => `@${match[1]}`))];

export type Tally = { name: string; count: number; ids: string[]; accounts: string[]; platforms: string[] };
function tally(entries: Iterable<[string, InformationSource]>): Tally[] {
  const found = new Map<string, Tally>();
  for (const [name, source] of entries) {
    const key = name.toLowerCase(), entry = found.get(key) ?? { name, count: 0, ids: [], accounts: [], platforms: [] };
    entry.count++;
    if (!entry.ids.includes(source.id)) entry.ids.push(source.id);
    const account = accountOf(source), platform = platformOf(source);
    // Posts whose account could not be read are counted, never listed as one account.
    if (account !== UNKNOWN_ACCOUNT && !entry.accounts.some(known => known.toLowerCase() === account.toLowerCase())) entry.accounts.push(account);
    if (!entry.platforms.includes(platform)) entry.platforms.push(platform);
    found.set(key, entry);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The accounts that posted, the hashtags posts carry and the accounts they mention, from the posts collected. */
export function socialTallies(sources: readonly InformationSource[]) {
  const posts = sources.filter(isPost);
  return {
    posts,
    // Posts whose account could not be read are one row per platform; that row is not an account, so however many posts it
    // counts it follows the accounts that are named.
    accounts: tally(posts.map(source => [accountOf(source) === UNKNOWN_ACCOUNT ? `Account not identified (${platformOf(source)})` : `${accountOf(source)} (${platformOf(source)})`, source] as [string, InformationSource]))
      .sort((a, b) => Number(!a.accounts.length) - Number(!b.accounts.length)),
    hashtags: tally(posts.flatMap(source => hashtagsIn(postText(source)).map(tag => [tag, source] as [string, InformationSource]))),
    mentions: tally(posts.flatMap(source => mentionsIn(postText(source)).filter(handle => handle.toLowerCase() !== accountOf(source).toLowerCase()).map(handle => [handle, source] as [string, InformationSource]))),
  };
}

/** unidentified: posts whose account could not be read, counted apart from the accounts that are named. */
export type Sightings = { mentions: number; posts: number; articles: number; platforms: { platform: string; mentions: number }[]; accounts: string[]; unidentified: number; outlets: string[]; firstSeen: string | null; lastSeen: string | null };
/** Each name once, whatever its case, in the order first seen. */
const once = (names: readonly string[]) => names.filter((name, index) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index);
/** Where a claim was seen, counted from the sources cited for it. */
export function sightingsOf(sources: readonly InformationSource[]): Sightings {
  const platforms = new Map<string, number>();
  for (const source of sources) platforms.set(platformOf(source), (platforms.get(platformOf(source)) ?? 0) + 1);
  const dated = sources.map(source => source.publishedAt).filter((value): value is string => Boolean(value) && Number.isFinite(Date.parse(value!))).sort((a, b) => Date.parse(a) - Date.parse(b));
  const posted = sources.filter(isPost).map(accountOf);
  return {
    mentions: sources.length, posts: posted.length, articles: sources.filter(source => !isPost(source)).length,
    platforms: [...platforms].map(([platform, mentions]) => ({ platform, mentions })).sort((a, b) => b.mentions - a.mentions || a.platform.localeCompare(b.platform)),
    accounts: once(posted.filter(name => name !== UNKNOWN_ACCOUNT)), unidentified: posted.filter(name => name === UNKNOWN_ACCOUNT).length,
    outlets: once(sources.filter(source => !isPost(source)).map(accountOf)),
    firstSeen: dated[0] ?? null, lastSeen: dated.at(-1) ?? null,
  };
}
