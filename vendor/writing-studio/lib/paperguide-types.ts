export type PaperGuideResearchMode = "api" | "mcp";

export type PaperGuideApiSource = "all" | "arxiv" | "pubmed" | "semantic_scholar";

export type PaperGuideFieldOfStudy =
  | "all"
  | "computer_science"
  | "medicine"
  | "biology"
  | "physics"
  | "chemistry"
  | "mathematics"
  | "engineering"
  | "economics"
  | "psychology"
  | "environmental_science";

export type PaperGuideConnectionStatus = {
  connected: boolean;
  state: "connected" | "disconnected" | "unavailable";
};

export type PaperGuidePaper = {
  id: string;
  title: string;
  abstract: string;
  authors: string[];
  journal: string;
  publicationYear: number | null;
  doi: string;
  url: string;
  citationCount: number | null;
  openAccess: boolean | null;
  source: string;
  fieldOfStudy: string;
};

export type PaperGuideAcademicResearch = {
  state: "ready" | "empty";
  mode: PaperGuideResearchMode;
  query: string;
  summary: string;
  papers: PaperGuidePaper[];
  requestedAt: string;
};

export type PaperGuideApiSearchInput = {
  query: string;
  source?: PaperGuideApiSource;
  fieldOfStudy?: PaperGuideFieldOfStudy;
  year?: number | null;
  limit?: number;
};

export type PaperGuideApiUsage = {
  monthlyUsed: number | null;
  monthlyQuota: number | null;
  rateLimitPerMinute: number | null;
  checkedAt: string;
};

export type PaperGuideConnectionActionResult =
  | { success: true; status: PaperGuideConnectionStatus }
  | { success: false; message: string };

export type PaperGuideBeginActionResult =
  | { success: true; authorizationUrl: string }
  | { success: false; message: string };

export type PaperGuideResearchActionResult =
  | { success: true; research: PaperGuideAcademicResearch }
  | { success: false; message: string; reconnect?: boolean };

export type PaperGuideUsageActionResult =
  | { success: true; usage: PaperGuideApiUsage }
  | { success: false; message: string };
