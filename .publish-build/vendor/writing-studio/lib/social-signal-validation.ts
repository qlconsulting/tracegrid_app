import {
  SOCIAL_CATEGORIES,
  socialPostSource,
} from "@/vendor/writing-studio/lib/social-source-policy";

export function socialText(value: unknown, max = 2000): string {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
        .replace(
          /https?:\/\/[^\s]*(?:rtrvr\.ai|socialbu\.com|miromiro\.app|proshare\.in)[^\s]*/gi,
          "",
        )
        .replace(
          /\b(?:rtrvr(?:\.ai)?|SocialBu|MiroMiro|Proshare)\b/gi,
          "TraceGrid",
        )
        .trim()
        .slice(0, max)
    : "";
}
export function socialMediaUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return "";
    const hosts = [
      "redd.it",
      "redditmedia.com",
      "licdn.com",
      "twimg.com",
      "fbcdn.net",
      "cdninstagram.com",
      "ytimg.com",
      "googlevideo.com",
      "tiktokcdn.com",
      "tiktokcdn-us.com",
      "tiktokcdn-eu.com",
      "bsky.app",
      "bsky.network",
      "pinimg.com",
    ];
    if (
      !hosts.some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
    )
      return "";
    if (
      /avatar|profile|favicon|logo|sprite|emoji|\.svg(?:\?|$)/i.test(
        url.pathname,
      )
    )
      return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function evidencedDate(
  value: unknown,
  quote: unknown,
  page: string,
  retrievedAt: string,
): string {
  if (
    typeof value !== "string" ||
    typeof quote !== "string" ||
    quote.length < 3 ||
    quote.length > 120 ||
    !page.includes(quote)
  )
    return "";
  const parsed = Date.parse(value);
  const retrieved = Date.parse(retrievedAt);
  if (
    !Number.isFinite(parsed) ||
    !Number.isFinite(retrieved) ||
    parsed > retrieved + 300_000 ||
    parsed < retrieved - 7 * 86400_000
  )
    return "";
  const literal = Date.parse(quote);
  if (Number.isFinite(literal)) {
    const hasTime = /\d{1,2}:\d{2}/.test(quote);
    if (
      hasTime
        ? Math.abs(literal - parsed) < 60_000
        : new Date(literal).toISOString().slice(0, 10) ===
          new Date(parsed).toISOString().slice(0, 10)
    )
      return new Date(parsed).toISOString();
    return "";
  }
  const relative = quote
    .trim()
    .match(
      /^(\d+)\s*(m|min|minute|minutes|h|hr|hour|hours|d|day|days)\s*(?:ago)?$/i,
    );
  if (!relative) return "";
  const unit = relative[2].toLowerCase();
  const duration = unit.startsWith("d")
    ? 86400_000
    : unit.startsWith("h")
      ? 3600_000
      : 60_000;
  const expected = retrieved - Number(relative[1]) * duration;
  return Math.abs(expected - parsed) <= duration
    ? new Date(expected).toISOString()
    : "";
}

export function validateScrapedSocialSignal(
  value: Record<string, unknown>,
  candidate: {
    url: string;
    platform: string;
    text: string;
    retrievedAt: string;
  },
) {
  const source = socialPostSource(candidate.url);
  if (
    !source ||
    source.platform !== candidate.platform ||
    value.isOriginalPost !== true ||
    value.isNewsReshare !== false
  )
    return null;
  const excerpt = typeof value.excerpt === "string" ? value.excerpt.trim() : "";
  const author = typeof value.author === "string" ? value.author.trim() : "";
  const publishedAt = evidencedDate(
    value.publishedAt,
    value.dateEvidence,
    candidate.text,
    candidate.retrievedAt,
  );
  if (
    excerpt.length < 60 ||
    excerpt.length > 1800 ||
    !candidate.text.includes(excerpt) ||
    !author ||
    !candidate.text.includes(author) ||
    !publishedAt
  )
    return null;
  const headline = socialText(value.headline, 260);
  const summary = socialText(value.summary, 1500);
  if (headline.length < 12 || summary.length < 40) return null;
  const media = Array.isArray(value.media)
    ? value.media
        .flatMap((entry) => {
          if (!entry || typeof entry !== "object") return [];
          const asset = entry as Record<string, unknown>;
          const url = socialMediaUrl(asset.url);
          if (!url || !candidate.text.includes(String(asset.url))) return [];
          const poster = socialMediaUrl(asset.poster);
          return [
            {
              type:
                asset.type === "video"
                  ? ("video" as const)
                  : ("image" as const),
              url,
              source: "post",
              alt: socialText(asset.alt, 300),
              poster:
                poster && candidate.text.includes(String(asset.poster))
                  ? poster
                  : "",
              width: null,
              height: null,
            },
          ];
        })
        .slice(0, 6)
    : [];
  return {
    version: 1,
    headline,
    summary,
    author: socialText(author, 160),
    platform: source.platform,
    sourceName: `${source.label} | ${socialText(author, 160)}`,
    sourceUrl: source.url,
    sourceDomain: new URL(source.url).hostname,
    category: SOCIAL_CATEGORIES.includes(String(value.category))
      ? String(value.category)
      : "Media & Culture",
    publishedAt,
    collectedAt: candidate.retrievedAt,
    trendScore: Math.max(0, Math.min(100, Number(value.trendScore) || 0)),
    verification: "Validated",
    sourceCount: 1,
    supportingSources: [] as string[],
    evidence: socialText(excerpt, 1800),
    status: "Published",
    clientVisible: true,
    imageUrl:
      media.find((asset) => asset.type === "image")?.url ||
      media.find((asset) => asset.poster)?.poster ||
      "",
    imageAlt: socialText(value.headline, 260),
    mediaAssets: media,
    mediaAssetCount: media.length,
  };
}
