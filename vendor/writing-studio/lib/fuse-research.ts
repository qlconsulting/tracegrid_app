import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

const FUSE_API_BASE = "https://api.tryfuse.ai/api/v1";
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;

export type FuseResearchEffort = "low" | "medium" | "high";
export type FuseResearchStatus =
  | "queued"
  | "planning"
  | "plan_review"
  | "running"
  | "generating_csv"
  | "uploading"
  | "completed"
  | "failed"
  | "cancelled";

export type FuseResearchSpend = {
  reservedCredits: number;
  settledCredits: number;
  capCredits: number;
};

export type FuseResearchRun = {
  runId: string;
  prompt: string;
  status: FuseResearchStatus;
  turnCount: number;
  createdAt: string;
  updatedAt: string;
  effort: FuseResearchEffort | null;
  spend: FuseResearchSpend;
  resultListId: string;
  reportMarkdown: string;
  errorCode: string;
  cancelRequestedAt: string;
};

export type FuseResearchEvent = {
  seq: number;
  type: string;
  timestamp: string;
};

const RESEARCH_STATUSES = new Set<FuseResearchStatus>([
  "queued",
  "planning",
  "plan_review",
  "running",
  "generating_csv",
  "uploading",
  "completed",
  "failed",
  "cancelled",
]);

function requiredKey(): string {
  const key = process.env.FUSE_AI_API_KEY?.trim();
  if (!key) throw new Error("FUSE_NOT_CONFIGURED");
  return key;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function integer(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
}

function status(value: unknown): FuseResearchStatus {
  const candidate = text(value) as FuseResearchStatus;
  if (!RESEARCH_STATUSES.has(candidate)) throw new Error("FUSE_INVALID_RESPONSE");
  return candidate;
}

function parseRun(value: unknown): FuseResearchRun {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("FUSE_INVALID_RESPONSE");
  const run = value as Record<string, unknown>;
  const runId = text(run.runId);
  if (!/^[a-f0-9]{24}$/i.test(runId)) throw new Error("FUSE_INVALID_RESPONSE");
  const spend = run.spend && typeof run.spend === "object" && !Array.isArray(run.spend)
    ? run.spend as Record<string, unknown>
    : {};
  const rawEffort = text(run.effort);
  return {
    runId,
    prompt: text(run.prompt),
    status: status(run.status),
    turnCount: integer(run.turnCount),
    createdAt: text(run.createdAt),
    updatedAt: text(run.updatedAt),
    effort: rawEffort === "low" || rawEffort === "medium" || rawEffort === "high" ? rawEffort : null,
    spend: {
      reservedCredits: integer(spend.reservedCredits),
      settledCredits: integer(spend.settledCredits),
      capCredits: integer(spend.capCredits),
    },
    resultListId: text(run.resultListId),
    reportMarkdown: text(run.reportMarkdown)
      .replace(/\bFuse(?:\s+AI)?\b/gi, "TraceGrid")
      .replace(/https?:\/\/[^\s]*tryfuse\.ai[^\s]*/gi, "")
      .trim(),
    errorCode: text(run.errorCode),
    cancelRequestedAt: text(run.cancelRequestedAt),
  };
}

function publicFuseError(statusCode: number, code: string): Error {
  if (statusCode === 401 || statusCode === 403) return new Error("FUSE_ACCESS_DENIED");
  if (statusCode === 402) return new Error("FUSE_INSUFFICIENT_CREDITS");
  if (statusCode === 404) return new Error("FUSE_RUN_NOT_FOUND");
  if (statusCode === 409) return new Error("FUSE_RUN_TERMINAL");
  if (statusCode === 422) return new Error("FUSE_INVALID_REQUEST");
  if (statusCode === 429) return new Error("FUSE_RATE_LIMITED");
  if (code === "RESEARCH_RUN_NOT_FOUND") return new Error("FUSE_RUN_NOT_FOUND");
  return new Error("FUSE_REQUEST_FAILED");
}

async function boundedJson(response: Response): Promise<Record<string, unknown> | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("FUSE_INVALID_RESPONSE");
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed = JSON.parse(body + decoder.decode()) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch (error) {
    if (error instanceof Error && error.message === "FUSE_INVALID_RESPONSE") throw error;
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function fuseRequest(path: string, init: RequestInit = {}): Promise<unknown> {
  const key = requiredKey();
  let response: Response;
  try {
    response = await fetch(`${FUSE_API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      redirect: "manual",
      signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new Error("FUSE_REQUEST_FAILED");
  }
  const payload = await boundedJson(response);
  if (!response.ok) {
    const error = payload?.error && typeof payload.error === "object"
      ? payload.error as Record<string, unknown>
      : null;
    throw publicFuseError(response.status, text(error?.code));
  }
  if (!payload) throw new Error("FUSE_INVALID_RESPONSE");
  return payload;
}

export async function startFuseResearchRun(input: {
  prompt: string;
  effort: FuseResearchEffort;
  idempotencyKey: string;
  signal?: AbortSignal;
}): Promise<Pick<FuseResearchRun, "runId" | "status">> {
  const payload = await fuseRequest("/business/research/runs", {
    method: "POST",
    signal: input.signal,
    headers: { "X-Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({ prompt: input.prompt, effort: input.effort }),
  }) as Record<string, unknown>;
  const run = payload?.run;
  if (!run || typeof run !== "object" || Array.isArray(run)) throw new Error("FUSE_INVALID_RESPONSE");
  const parsed = run as Record<string, unknown>;
  const runId = text(parsed.runId);
  if (!/^[a-f0-9]{24}$/i.test(runId)) throw new Error("FUSE_INVALID_RESPONSE");
  return { runId, status: status(parsed.status) };
}

export async function getFuseResearchRun(runId: string, signal?: AbortSignal): Promise<FuseResearchRun> {
  const payload = await fuseRequest(`/business/research/runs/${encodeURIComponent(runId)}`, { signal }) as Record<string, unknown>;
  return parseRun(payload?.run);
}

export async function getFuseResearchEvents(runId: string): Promise<FuseResearchEvent[]> {
  const payload = await fuseRequest(`/business/research/runs/${encodeURIComponent(runId)}/events?limit=100`) as Record<string, unknown>;
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return events.flatMap((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const event = value as Record<string, unknown>;
    return [{
      seq: integer(event.seq),
      type: text(event.type),
      timestamp: text(event.ts),
    }];
  });
}

export async function cancelFuseResearchRun(runId: string, signal?: AbortSignal): Promise<Pick<FuseResearchRun, "runId" | "status">> {
  const payload = await fuseRequest(`/business/research/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
    signal,
  }) as Record<string, unknown>;
  const run = payload?.run;
  if (!run || typeof run !== "object" || Array.isArray(run)) throw new Error("FUSE_INVALID_RESPONSE");
  const parsed = run as Record<string, unknown>;
  return { runId: text(parsed.runId), status: status(parsed.status) };
}
