import { SOCIAL_INTELLIGENCE_TOPICS } from "./social-intelligence-topics";

export const SOCIAL_PLATFORMS = [
  {
    key: "reddit",
    label: "Reddit",
    hosts: [
      "reddit.com",
      "www.reddit.com",
      "old.reddit.com",
      "new.reddit.com",
      "m.reddit.com",
    ],
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    hosts: ["linkedin.com", "www.linkedin.com", "m.linkedin.com"],
  },
  {
    key: "x",
    label: "X",
    hosts: [
      "x.com",
      "www.x.com",
      "twitter.com",
      "www.twitter.com",
      "mobile.twitter.com",
    ],
  },
  {
    key: "facebook",
    label: "Facebook",
    hosts: [
      "facebook.com",
      "www.facebook.com",
      "m.facebook.com",
      "web.facebook.com",
    ],
  },
  {
    key: "instagram",
    label: "Instagram",
    hosts: ["instagram.com", "www.instagram.com"],
  },
  {
    key: "youtube",
    label: "YouTube",
    hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"],
  },
  {
    key: "tiktok",
    label: "TikTok",
    hosts: ["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
  },
  {
    key: "threads",
    label: "Threads",
    hosts: ["threads.com", "www.threads.com", "threads.net", "www.threads.net"],
  },
  { key: "bluesky", label: "Bluesky", hosts: ["bsky.app"] },
  {
    key: "pinterest",
    label: "Pinterest",
    hosts: ["pinterest.com", "www.pinterest.com"],
  },
] as const;
export type SocialPlatformKey = (typeof SOCIAL_PLATFORMS)[number]["key"];
export const SOCIAL_CATEGORIES = [
  "Technology & AI",
  "Business & Markets",
  "Politics & Policy",
  "Breaking News",
  "Media & Culture",
];

// Only original post/discussion permalinks qualify, never a search, profile, redirect or publisher article.
export function socialPostSource(
  value: unknown,
): { platform: SocialPlatformKey; label: string; url: string } | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return null;
    const host = url.hostname.toLowerCase();
    const platform = SOCIAL_PLATFORMS.find((item) =>
      (item.hosts as readonly string[]).includes(host),
    );
    if (!platform) return null;
    const path = url.pathname;
    let accepted = false;
    switch (platform.key) {
      case "reddit":
        accepted = /^\/r\/[^/]+\/comments\/[a-z0-9]+(?:\/|$)/i.test(path);
        break;
      case "linkedin":
        accepted =
          /^\/(?:posts\/[^/]+|feed\/update\/urn:li:(?:activity|share|ugcPost):\d+)\/?$/i.test(
            path,
          );
        break;
      case "x":
        accepted =
          /^\/(?:[^/]+\/status|i\/web\/status)\/\d+(?:\/(?:photo|video)\/\d+)?\/?$/.test(
            path,
          );
        break;
      case "facebook":
        accepted =
          /^\/(?:[^/]+\/posts\/[^/]+|[^/]+\/videos\/\d+|reel\/\d+|groups\/[^/]+\/(?:posts|permalink)\/\d+)\/?$/.test(
            path,
          ) ||
          (path === "/watch/" &&
            /^\d+$/.test(url.searchParams.get("v") || "")) ||
          (/^\/(?:permalink|story)\.php$/.test(path) &&
            /^[\w]+$/.test(url.searchParams.get("story_fbid") || "") &&
            /^\d+$/.test(url.searchParams.get("id") || ""));
        break;
      case "instagram":
        accepted = /^\/(?:p|reel|tv)\/[\w-]+\/?$/.test(path);
        break;
      case "youtube":
        accepted =
          host === "youtu.be"
            ? /^\/[\w-]{11}\/?$/.test(path)
            : (path === "/watch" &&
                /^[\w-]{11}$/.test(url.searchParams.get("v") || "")) ||
              /^\/(?:shorts|live)\/[\w-]{11}\/?$/.test(path);
        break;
      case "tiktok":
        accepted = /^\/@[^/]+\/(?:video|photo)\/\d+\/?$/.test(path);
        break;
      case "threads":
        accepted = /^\/@[^/]+\/post\/[\w-]+\/?$/.test(path);
        break;
      case "bluesky":
        accepted = /^\/profile\/[^/]+\/post\/[\w]+\/?$/.test(path);
        break;
      case "pinterest":
        accepted = /^\/pin\/\d+\/?$/.test(path);
        break;
    }
    if (!accepted) return null;
    url.protocol = "https:";
    url.hash = "";
    const keep =
      platform.key === "youtube"
        ? ["v"]
        : platform.key === "facebook"
          ? ["v", "story_fbid", "id"]
          : [];
    for (const key of [...url.searchParams.keys()])
      if (!keep.includes(key)) url.searchParams.delete(key);
    if (platform.key === "x") {
      url.hostname = "x.com";
      url.pathname = path
        .replace(/\/(?:photo|video)\/\d+\/?$/, "")
        .replace(/^\/i\/web\/status\//, "/i/status/");
    } else if (platform.key === "reddit") url.hostname = "www.reddit.com";
    else if (platform.key === "threads") url.hostname = "www.threads.com";
    else if (platform.key === "youtube") {
      const id =
        host === "youtu.be"
          ? path.split("/")[1]
          : url.searchParams.get("v") || path.split("/")[2];
      url.hostname = "www.youtube.com";
      url.pathname = "/watch";
      url.search = new URLSearchParams({ v: id! }).toString();
    } else if (platform.key !== "bluesky")
      url.hostname = `www.${platform.hosts[0]}`;
    url.searchParams.sort();
    return {
      platform: platform.key,
      label: platform.label,
      url: url.toString(),
    };
  } catch {
    return null;
  }
}

export function socialDiscoveryTargets(at: Date) {
  const topics = SOCIAL_INTELLIGENCE_TOPICS;
  const cycle = Math.floor(at.getTime() / 43_200_000) % topics.length;
  return SOCIAL_PLATFORMS.map((platform, index) => {
    const query = topics[(cycle + index) % topics.length];
    const q = encodeURIComponent(query);
    const targets: Record<SocialPlatformKey, string> = {
      reddit: `https://www.reddit.com/search/?q=${q}&sort=top&t=week&type=posts`,
      linkedin: `https://www.linkedin.com/search/results/content/?keywords=${q}&sortBy=%22date_posted%22`,
      x: `https://x.com/search?q=${q}&src=typed_query&f=live`,
      facebook: `https://www.facebook.com/search/posts/?q=${q}`,
      instagram: `https://www.instagram.com/explore/tags/${query.replaceAll(" ", "")}/`,
      youtube: `https://www.youtube.com/results?search_query=${q}`,
      tiktok: `https://www.tiktok.com/search?q=${q}`,
      threads: `https://www.threads.com/search?q=${q}&serp_type=default`,
      bluesky: `https://bsky.app/search?q=${q}`,
      pinterest: `https://www.pinterest.com/search/pins/?q=${q}`,
    };
    return {
      platform: platform.key,
      label: platform.label,
      query,
      url: targets[platform.key],
    };
  });
}

export function socialScrapePage(tab: Record<string, unknown>) {
  const parts: string[] = [];
  const links: string[] = [];
  let visited = 0;
  function walk(value: unknown, depth = 0) {
    if (depth > 15 || visited++ > 15000) return;
    if (typeof value === "string") {
      parts.push(value.slice(0, 18000));
      if (/^https?:\/\//.test(value)) links.push(value);
    } else if (value && typeof value === "object")
      for (const item of Object.values(value)) walk(item, depth + 1);
  }
  if (typeof tab.content === "string") parts.push(tab.content.slice(0, 18000));
  if (typeof tab.tree === "string") {
    try {
      walk(JSON.parse(tab.tree));
    } catch {
      parts.push(tab.tree.slice(0, 60000));
    }
  } else walk(tab.tree);
  walk(tab.elementLinkRecord);
  return { text: parts.join("\n").slice(0, 80000), links };
}

export function socialDiscoveryCandidates(
  tree: string,
  platform: SocialPlatformKey,
  limit = 4,
  links: string[] = [],
) {
  const found = new Map<string, { url: string; platform: SocialPlatformKey }>();
  const urls = [
    ...links,
    ...Array.from(tree.matchAll(/href="([^"\s]+)"/g), (match) => match[1]),
  ];
  for (const value of urls) {
    const source = socialPostSource(value.replaceAll("&amp;", "&"));
    if (source?.platform === platform)
      found.set(source.url, { url: source.url, platform });
    if (found.size >= limit) break;
  }
  return [...found.values()];
}
