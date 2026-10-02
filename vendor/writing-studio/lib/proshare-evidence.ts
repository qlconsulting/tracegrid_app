import { proshareObject as object, prosharePublicUrl, type ProshareReadResult } from "./proshare-core";
import { socialPostSource } from "./social-source-policy";
import { socialMediaUrl, socialText } from "./social-signal-validation";
import type { GeneralChatScrapeSource } from "./general-chat-tools";
type Json = Record<string, unknown>;
const text = (v: unknown, max = 12000) => typeof v === "string" ? socialText(v, max) : "";
export type ProsharePostPage = { url: string; platform: string; text: string; retrievedAt: string };
function date(value: unknown) {
  const timestamp = typeof value === "number" ? (value < 1e12 ? value * 1000 : value) : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}
export function compactProshareData(data: unknown, max = 16000): string {
  let visited = 0;
  function clean(value: unknown, depth = 0): unknown {
    if (depth > 9 || visited++ > 3000) return undefined;
    if (typeof value === "string") return value.replace(/<[^>]+>/g, " ").slice(0, 5000);
    if (Array.isArray(value)) return value.slice(0, 24).map(v => clean(v, depth + 1));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([k]) => !/^(?:html|body_html|selftext_html|usage|credits|billing|metadata|avatar|profile_image|profile_pic|cursor|continuationToken)$/i.test(k)).map(([k, v]) => [k, clean(v, depth + 1)]));
    return value;
  }
  return socialText(JSON.stringify(clean(data)), max);
}
export function prosharePostPages(result: ProshareReadResult): ProsharePostPage[] {
  const found = new Map<string, ProsharePostPage>(); let visited = 0;
  function walk(value: unknown, depth = 0) {
    if (depth > 9 || visited++ > 2500 || found.size >= 20) return;
    if (Array.isArray(value)) { for (const row of value.slice(0, 40)) walk(row, depth + 1); return; }
    const row = object(value); if (!Object.keys(row).length) return;
    let candidate = text(row.permalink || row.url || row.share_url || row.webVideoUrl, 4096);
    if (result.tool.includes("reddit") && typeof row.subreddit === "string" && /^[a-z0-9]+$/i.test(String(row.id || ""))) candidate = `https://www.reddit.com/r/${encodeURIComponent(row.subreddit)}/comments/${row.id}/`;
    if (candidate.startsWith("/r/")) candidate = `https://www.reddit.com${candidate}`;
    if (!candidate && result.tool.includes("tiktok") && /^\d+$/.test(String(row.aweme_id || "")) && text(object(row.author).unique_id)) candidate = `https://www.tiktok.com/@${encodeURIComponent(text(object(row.author).unique_id))}/video/${row.aweme_id}`;
    if (!candidate && result.tool.includes("insta") && /^[\w-]+$/.test(text(row.shortcode || row.code))) candidate = `https://www.instagram.com/p/${row.shortcode || row.code}/`;
    const source = socialPostSource(candidate);
    const record = object(row.record);
    const body = [row.title, row.selftext, row.description, object(row.caption).text || row.caption, row.desc, row.full_text, row.text, record.text].map(v => text(v)).filter(Boolean).join("\n").slice(0, 13000);
    if (source && body) {
      const author = typeof row.author === "string" ? row.author : text(object(row.author).name || object(row.author).displayName || object(row.author).nickname || object(row.author).unique_id || object(row.author).handle || object(row.user).username || object(row.owner).username || object(row.channel).name);
      const published = date(row.datePublished || row.created_at || row.created_utc || row.create_time || row.taken_at || row.taken_at_timestamp || row.publishedAt || row.publishDate || record.createdAt);
      const urls = [...JSON.stringify(row).matchAll(/https?:[^\s"<>\\]+/g)].map(match => match[0]).filter(url => socialMediaUrl(url)).slice(0, 8);
      const content = `Source: ${source.url}\nAuthor: ${author || "Not supplied"}\nPublished: ${published || "Not supplied"}\n${body}\nAttached media: ${urls.join("\n")}\nObserved public fields: ${compactProshareData(row, 5000)}`;
      found.set(source.url, { url: source.url, platform: source.platform, text: content, retrievedAt: result.retrievedAt });
      return; // Nested recommendations are not independent evidence for this post.
    }
    for (const [key, child] of Object.entries(row)) if (!/video|music|avatar|statistics|image|cover|recommended|related|watchNext/i.test(key)) walk(child, depth + 1);
  }
  walk(result.data);
  return [...found.values()];
}
function useful(value: unknown, depth = 0): boolean {
  if (depth > 8) return false;
  if (typeof value === "string") return value.trim().length > 2;
  if (Array.isArray(value)) return value.some(v => useful(v, depth + 1));
  return Object.entries(object(value)).some(([key, val]) => !/^(?:success|status|query|cursor|after|has_more|cached|cached_at|credits|usage|metadata|transcriptNotAvailable)$/i.test(key) && useful(val, depth + 1));
}
export function proshareEvidence(result: ProshareReadResult): GeneralChatScrapeSource[] {
  const indexed = /search_linkedin_posts|search_insta_(?:hashtag|profiles|reels)/.test(result.tool);
  const limitation = `${indexed ? "Search-indexed public results; coverage is incomplete. " : "Bounded public platform results. "}Underlying pages were not independently reviewed. Engagement is an observed snapshot, not population-wide popularity.${result.tool.includes("sponsor") ? " Sponsorship findings are inferred, not official confirmations." : ""}${result.tool === "fetch_x_tweets" ? " Profile results can be popular rather than latest posts." : ""}${/transcript/.test(result.tool) ? " Transcription may be unavailable or machine-generated; verify important quotations." : ""}`;
  const pages = prosharePostPages(result);
  if (pages.length) return pages.slice(0, 12).map(page => ({ title: `${socialPostSource(page.url)!.label} public discussion`, url: page.url, content: page.text, evidence: [], retrievedAt: result.retrievedAt, publisher: socialPostSource(page.url)!.label, reviewType: "research-extract", verification: "Public platform data reviewed", limitation }));
  if (!useful(result.data)) return [];
  const urls: string[] = [];
  if (typeof result.args.url === "string") urls.push(result.args.url);
  for (const match of JSON.stringify(result.data).matchAll(/https?:[^\s"<>\\]+/g)) { const url = prosharePublicUrl(match[0]); if (url) urls.push(url); if (urls.length >= 5) break; }
  const roots: Record<string, string> = { tiktok: "https://www.tiktok.com/", insta: "https://www.instagram.com/", youtube: "https://www.youtube.com/", linkedin: "https://www.linkedin.com/", x: "https://x.com/", reddit: "https://www.reddit.com/", facebook: "https://www.facebook.com/ads/library/", google: "https://adstransparency.google.com/", threads: "https://www.threads.com/", bluesky: "https://bsky.app/" };
  const platform = result.tool.split("_")[1], root = roots[platform];
  let navigation = root;
  if (root && typeof result.args.handle === "string" && /^@?[\w.-]+$/.test(result.args.handle)) {
    const handle = result.args.handle.replace(/^@/, "");
    navigation = `${root}${["tiktok", "youtube", "threads"].includes(platform) ? "@" : platform === "bluesky" ? "profile/" : ""}${encodeURIComponent(handle)}`;
  }
  // Aggregate/profile tools may not supply individual permalinks. Label their platform
  // navigation link explicitly rather than claim an independently reviewed source page.
  const observed = urls.map(v => prosharePublicUrl(v)).find(Boolean);
  const url = observed || prosharePublicUrl(navigation);
  if (!url) return [];
  return [{ title: `${new URL(url).hostname} public evidence`, url, content: compactProshareData(result.data), evidence: [], retrievedAt: result.retrievedAt, publisher: new URL(url).hostname, reviewType: "research-extract", verification: "Public platform data reviewed", limitation: limitation + (!observed ? " The link opens the platform/profile for verification; it is not a separately reviewed source page." : "") }];
}

export const PROSHARE_DISCOVERY: Record<string, (query: string) => { tool: string; args: Json }> = {
  reddit: query => ({ tool: "search_reddit", args: { query, filter: "posts", sort: "top", timeframe: "week" } }),
  linkedin: query => ({ tool: "search_linkedin_posts", args: { query, date_posted: "last-week" } }),
  tiktok: query => ({ tool: "search_tiktok_keyword", args: { query, date_posted: "this-week", sort_by: "most-liked" } }),
  youtube: query => ({ tool: "search_youtube", args: { query, type: "videos", uploadDate: "this_week", sortBy: "relevance", includeExtras: "true" } }),
  instagram: query => ({ tool: "search_insta_popular", args: { query } }),
  threads: query => ({ tool: "search_threads", args: { query } }),
};
