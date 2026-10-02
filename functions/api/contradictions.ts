import { json } from "../_lib/http";

const BASELINE_WRITES = new Set(["applytobaseline", "writebaseline", "promote", "mutatetoolmap", "mutatedirectory"]);
const MAX_BYTES = 4096;

function forbiddenWrite(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return Object.keys(value as Record<string, unknown>).some((key) => BASELINE_WRITES.has(key.toLowerCase()));
}

/**
 * Edge gate for contradiction notices.
 * It does not write Teable baselines or the NoCodeBackend journal. Those credentials stay in the Cloudflare dashboard.
 */
export const onRequestPost: PagesFunction = async (context) => {
  const raw = await context.request.text();
  if (raw.length > MAX_BYTES) return json({ accepted: false, persisted: false, baselinesChanged: false, error: "Contradiction notice is too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ accepted: false, persisted: false, baselinesChanged: false, error: "Send a JSON contradiction notice." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ accepted: false, persisted: false, baselinesChanged: false, error: "Send one contradiction object." }, 400);
  if (forbiddenWrite(body)) return json({ accepted: false, persisted: false, baselinesChanged: false, error: "This route cannot change a Teable baseline." }, 409);
  return json({
    accepted: true,
    persisted: false,
    baselinesChanged: false,
    queue: "edge",
    detail: "The notice passed the edge check. Teable baselines and the NoCodeBackend journal were not written.",
  }, 202);
};

export const onRequestGet: PagesFunction = () => json({
  route: "/api/contradictions",
  runtime: "cloudflare-pages",
  persisted: false,
  baselinesChanged: false,
  detail: "Contradiction notices are checked here and are not written to Teable or NoCodeBackend.",
});
