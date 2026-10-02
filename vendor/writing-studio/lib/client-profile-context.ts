import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, timingSafeEqual } from "node:crypto";
import { emptyProfile, PROFILE_FIELDS, profileContext, profileObject, profilePreamble, profileNeedsSharingReview, type ProfileAgent, type ProfileKey, type ProfileSnapshot } from "@/vendor/writing-studio/lib/client-profile";
import { latestProfile, profileAccount, readProfileSnapshot, recordProfileSignal, type ProfileSignal } from "@/lib/tracegrid/writing-studio/client-profile-store";

type Context = { snapshot: ProfileSnapshot; account: string; agent: ProfileAgent; question: string; signal: ProfileSignal; sharingReview: boolean };
const sessions = new AsyncLocalStorage<Context>();
function secret(): string { const key = process.env.TEABLE_APP_TOKEN; if (!key) throw Error("Profile context unavailable"); return key; }
function sign(account: string, revision: number): string {
  const body = Buffer.from(JSON.stringify({ account, revision })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(`profile-v1:${body}`).digest("base64url")}`;
}
function open(token: string, account: string): number | null {
  try {
    if (token.length > 600) return null;
    const [body, signature, extra] = token.split("."); if (!body || !signature || extra) return null;
    const expected = createHmac("sha256", secret()).update(`profile-v1:${body}`).digest(), actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const value = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return value.account === account && Number.isSafeInteger(value.revision) && value.revision >= 0 && value.revision < 1_000_000_000 ? value.revision : null;
  } catch { return null; }
}
export async function withProfileSession<T extends object>(input: { token?: string; agent: ProfileAgent; question: string; existingThread?: boolean; applyNow?: boolean }, run: () => Promise<T>): Promise<T & { profileContextToken?: string; profileReviewRequired?: boolean }> {
  let context: Context | undefined;
  try {
    const account = await profileAccount();
    if (account) {
      // A legacy thread has a frozen empty context; forged tokens never select another snapshot or silently load a newer one.
      const revision = input.applyNow ? undefined : input.token ? open(input.token, account.key) : input.existingThread ? 0 : undefined;
      const snapshot = revision === null ? { revision: 0, savedAt: "", data: emptyProfile() } : await readProfileSnapshot(account.key, revision);
      context = { snapshot, account: account.key, agent: input.agent, question: input.question, signal: { fields: [], reasons: [] }, sharingReview: false };
    }
  } catch { /* Run the existing agent without personalization when profile reads fail. */ }
  if (!context) { if (input.applyNow) throw Error("PROFILE_CONTEXT_UNAVAILABLE"); return run(); }
  const active = context;
  const result = await sessions.run(active, run);
  if (active.snapshot.data.calibrationEnabled) {
    try { await recordProfileSignal(active.account, active.snapshot.revision, active.signal); } catch { /* Optional calibration cannot interrupt delivery. */ }
  }
  let profileContextToken: string | undefined;
  try { profileContextToken = sign(active.account, active.snapshot.revision); } catch { /* Keep a completed response if context signing is unavailable. */ }
  const workspaceAction = "workspaceAction" in result && result.workspaceAction && typeof result.workspaceAction === "object" ? { ...result.workspaceAction, profileContextToken } : undefined;
  return { ...result, ...(workspaceAction ? { workspaceAction } : {}), profileContextToken, ...(active.sharingReview ? { profileReviewRequired: true } : {}) };
}
function agentForSystem(system: string): ProfileAgent | null {
  // Extraction and tool planning receive only their deliberately selected public arguments.
  if (/Plan only missing public evidence|You plan public evidence reads|You route (?:TraceGrid Assistant|explicit requests for a private document workspace)|PROFILE_PUBLIC_EXTRACTION|PROFILE_PRIVATE_EDIT|Plan one or two professionally appropriate images ONLY|Inspect the actual image\. Return only JSON/i.test(system)) return null;
  if (/Academic Inquiry, Scholarship/.test(system)) return "academic";
  if (/Executive Data Analysis and Business Intelligence/.test(system)) return "data-analysis";
  if (/Executive Business and Social Intelligence/.test(system)) return "intelligence";
  if (/Executive Social Media (?:and )?Branding/.test(system)) return "social";
  if (/Intelligence Information Report Assistant|governed executive report|Write an executive|private executive chief of staff/i.test(system)) return "report";
  if (/executive(?: work)? assistant|MANDATORY governing runtime skills/i.test(system)) return "general";
  return null;
}
function includeReportRisks(question: string): boolean {
  if (/\b(?:do not|don't|exclude|omit|without)\b[\s\S]{0,60}\brisks\b/i.test(question)) return false;
  if (/\b(?:include|use|show|discuss|cover)\b[\s\S]{0,80}\b(?:my|our|saved|known|profile)\s+risks\b/i.test(question)) return true;
  return /\b(?:internal|confidential|private|board|risk review)\b/i.test(question) && !/\b(?:public|external|press release|social post|website|customers?|proposal)\b/i.test(question);
}
export async function applyClientProfile(system: string): Promise<string> {
  const detected = agentForSystem(system);
  if (!detected) return system;
  const active = sessions.getStore();
  const snapshot = active?.snapshot || await latestProfile();
  if (!snapshot) return system;
  const agent = active && ["academic", "social"].includes(active.agent) ? active.agent : detected === "general" ? active?.agent || detected : detected;
  return system + profilePreamble(snapshot.data, agent, Boolean(active && includeReportRisks(active.question)));
}
export function activeProfileThresholds(): number[] {
  const fields = sessions.getStore()?.snapshot.data.fields;
  return fields ? [fields.linkedinThreshold, fields.xThreshold].filter((value): value is number => typeof value === "number") : [];
}
export async function observeProfileOutput(system: string, output: string): Promise<void> {
  const detected = agentForSystem(system);
  if (!detected) return;
  let active = sessions.getStore();
  const agent = active && ["academic", "social"].includes(active.agent) ? active.agent : detected === "general" ? active?.agent || detected : detected;
  const standalone = !active;
  if (!active) {
    const snapshot = await latestProfile(), account = await profileAccount();
    if (!snapshot?.data.calibrationEnabled || !account) return;
    active = { snapshot, account: account.key, agent, question: "", signal: { fields: [], reasons: [] }, sharingReview: false };
  }
  if (agent === "social" || agent === "report") active.sharingReview ||= profileNeedsSharingReview(active.snapshot.data, output);
  if (!active.snapshot.data.calibrationEnabled) return;
  const contextText = JSON.stringify(profileContext(active.snapshot.data, agent, includeReportRisks(active.question)));
  for (const field of PROFILE_FIELDS) {
    const value = active.snapshot.data.fields[field.key], values = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
    if (values.some(item => item.length >= 4 && contextText.includes(item) && output.toLowerCase().includes(item.toLowerCase()))) active.signal.fields.push(field.key);
  }
  active.signal.fields = [...new Set(active.signal.fields)];
  const question = active.question.toLowerCase(), complexity = active.snapshot.data.fields.complexity;
  if ((complexity === "Technical" && /(?:simpler|plain language|less jargon)/.test(question)) || (complexity === "Plain language" && /(?:more technical|technical detail|more jargon)/.test(question))) active.signal.reasons.push("A revision request differed from your saved complexity preference.");
  if (agent === "intelligence") {
    try {
      const parsed = profileObject(JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/g, "")));
      for (const key of ["competitors", "risks"] as ProfileKey[]) {
        const known = active.snapshot.data.fields[key];
        if (Array.isArray(known) && known.length && Array.isArray(parsed[key]) && (parsed[key] as unknown[]).some(value => typeof value === "string" && !known.some(term => value.toLowerCase().includes(term.toLowerCase())))) active.signal.reasons.push("Recent intelligence may extend beyond your saved competitors or risks.");
      }
    } catch { /* Non-JSON responses are not inferred to contain new risk evidence. */ }
  }
  active.signal.reasons = [...new Set(active.signal.reasons)];
  if (standalone) await recordProfileSignal(active.account, active.snapshot.revision, active.signal).catch(() => undefined);
}
