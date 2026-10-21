import { gridUrl } from '../grid/contracts';

export const dashboardSourceGroups = [
  ['social', 'Social Platforms'],
  ['media', 'Media Sources'],
  ['official', 'Official Releases'],
  ['research', 'Research & Analytics'],
  ['other', 'Other / Unclassified'],
] as const;
export type DashboardSourceGroup = typeof dashboardSourceGroups[number][0];

const socialHosts = ['x.com', 'twitter.com', 'facebook.com', 'fb.watch', 'instagram.com', 'threads.net', 'threads.com', 'bsky.app', 'tiktok.com', 'youtube.com', 'youtu.be', 'linkedin.com', 'reddit.com', 'redd.it', 'snapchat.com', 'pinterest.com', 'pin.it', 'discord.com', 'discord.gg', 't.me', 'telegram.org', 'whatsapp.com', 'signal.org', 'twitch.tv', 'mastodon.social', 'mastodon.online', 'weibo.com', 'weibo.cn', 'wechat.com', 'weixin.qq.com', 'vk.com', 'line.me'];
const mediaHosts = ['bbc.com', 'bbc.co.uk', 'news.google.com', 'news.yahoo.com', 'reuters.com', 'apnews.com', 'cnn.com', 'theguardian.com', 'aljazeera.com', 'aljazeera.net', 'dw.com', 'france24.com', 'euronews.com', 'npr.org', 'pbs.org'];
const researchHosts = ['arxiv.org', 'pubmed.ncbi.nlm.nih.gov', 'pmc.ncbi.nlm.nih.gov', 'nature.com', 'science.org', 'sciencedirect.com', 'springer.com', 'jstor.org', 'rand.org', 'csis.org', 'brookings.edu', 'chathamhouse.org'];
const socialCategories = new Set(['x', 'twitter', 'facebook', 'instagram', 'threads', 'bluesky', 'tiktok', 'youtube', 'linkedin', 'reddit', 'snapchat', 'pinterest', 'discord', 'telegram', 'whatsapp', 'signal', 'twitch', 'mastodon', 'wechat', 'weibo', 'vk', 'line', 'social']);
const matches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** A public HTTPS source link, never a credential-bearing URL or a generated homepage. */
export const dashboardSourceUrl = gridUrl;

/** Display-only medium classification; never changes source governance, confidence, scope or location. */
export function dashboardSourceGroup(url: string | null, category?: string, mediaCatalog: readonly { domain: string }[] = []): DashboardSourceGroup {
  const safe = dashboardSourceUrl(url);
  if (safe) {
    const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, '');
    if (socialHosts.some(domain => matches(host, domain))) return 'social';
    if (mediaHosts.some(domain => matches(host, domain)) || mediaCatalog.some(item => matches(host, item.domain.toLowerCase()))) return 'media';
    if (researchHosts.some(domain => matches(host, domain)) || /\.(?:edu|ac\.uk|ac\.jp|edu\.[a-z]{2})$/.test(host)) return 'research';
    if (/\.(?:gov|mil|gov\.[a-z]{2}|gouv\.fr|gc\.ca)$/.test(host) || ['europa.eu', 'un.org', 'who.int', 'nato.int'].some(domain => matches(host, domain))) return 'official';
  }
  // A specific recorded category still covers outlets and federated platforms absent from the hostname directory.
  const recorded = category?.trim().toLowerCase() ?? '';
  if (socialCategories.has(recorded)) return 'social';
  if (['us-government', 'foreign-government', 'official'].includes(recorded)) return 'official';
  if (['academic', 'think-tanks', 'intelligence', 'media-journals', 'research'].includes(recorded)) return 'research';
  if (['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media'].includes(recorded)) return 'media';
  return 'other';
}
