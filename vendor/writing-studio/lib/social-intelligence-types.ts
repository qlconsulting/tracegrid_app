export type SocialIntelligencePlatform = {
  key: string;
  label: string;
};

export type SocialIntelligenceStream = {
  id: string;
  name: string;
  description: string;
  queries: string[];
  sources: string[];
  itemCount: number;
  lastItemAt: string;
  filterEnabled?: boolean;
};

export type SocialIntelligenceItem = {
  id: string;
  origin: "listening" | "curation";
  streamName: string;
  platform: string;
  title: string;
  body: string;
  authorName: string;
  authorAvatarUrl: string;
  permalink: string;
  mediaUrl: string;
  publishedAt: string;
  matchedQuery: string;
  sentiment: "positive" | "negative" | "neutral" | "mixed" | "unknown";
  tags: string[];
  score: number | null;
};

export type SocialIntelligenceSnapshot = {
  status: "ready" | "empty" | "unavailable";
  partial: boolean;
  streams: SocialIntelligenceStream[];
  platforms: SocialIntelligencePlatform[];
  items: SocialIntelligenceItem[];
  fetchedAt: string;
};
