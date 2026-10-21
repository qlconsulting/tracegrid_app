import {accountedResult} from './context-fixtures';
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {generateBriefing as modelBriefing,generatePlan as modelPlan,getCreditModel,type GenerationContext} from '../lib/tracegrid/ai';
const generationContext:GenerationContext={review:{agentId:'a1',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'test-review',methodKey:'test-method',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},configuration:{},agents:[{id:'a1',name:'Mission Conductor',role:'Orchestration'}],evidence:[{id:'e1',invocationId:'run-1',taskId:'task-1',agentId:'a3',missionId:'mission-1',connectionId:'connection-1',toolId:'tool-1',collectedAt:'2026-09-23T00:00:00Z',digest:'test-digest',data:{summary:'Controlled public filing record'},validation:'pending'}]};
const generatePlan=(input:typeof mission)=>modelPlan(input,generationContext);
const generateBriefing=(input=mission)=>modelBriefing(input,generationContext);
import { createIntelligenceHandlers } from "../lib/tracegrid/intelligence-handler";
import { AUTHORIZED_EMAIL } from "../lib/tracegrid/access-policy";
const { POST: securedPOST } = createIntelligenceHandlers(async () => null);
const {POST}=createIntelligenceHandlers(async()=>({subject:'controlled-administrator',email:AUTHORIZED_EMAIL,role:'administrator'}),(operation,input)=>operation==='plan'?modelPlan(input!,generationContext):modelBriefing(input??mission,generationContext));
import { resolveAgentConfiguration, skillRoster } from '../lib/tracegrid/skills';
import { emptyMission, missionSchema } from "../lib/tracegrid/intelligence-types";

const originalFetch = globalThis.fetch;
const originalBase = process.env.TEABLE_AI_API_BASE_URL;
const originalKey = process.env.TEABLE_AI_API_KEY;
const systemModel = { model: "test-system-model", label: "Teable system test model", isInstance: true };
const byokModel = { model: "test-byok-model", label: "Personal test model", isInstance: false };
// Retain coverage for saved missions that predate expected-deliverable selection.
const mission = { ...emptyMission, features:{evidence:true},sourceScope:{mode:'selected' as const,sources:['web' as const],explicit:true}, expectedDeliverable: undefined, name: "Public filings review", description: "Review public corporate filings for ownership changes.", focus: ["Corporate" as const] };
const plan = {
  overview: "Review authorized public records.",
  requirements: [{ id: "IR-01", objective: "Identify ownership changes.", sourceTypes: ["Corporate"], suggestedAgent: "Planning Agent", completionCriteria: "Corroborate each change against public filings." }],
  phases: ["Confirm scope", "Review collected filings"], gaps: ["No live source is connected."],
};
const briefing = {
  title: "Supplied evidence assessment", summary: "This assessment covers the supplied demo records.",
  findings: [{ claim: "The supplied ledger summary describes transfers.", evidenceIds: ["e1"], assessment: "Supported" }],
  riskAssessment: "The underlying documents are not available for independent verification.",
  recommendedActions: ["Review the original records."], gaps: ["The records are dated and illustrative."],
};

beforeEach(() => {
  process.env.TEABLE_AI_API_BASE_URL = "https://teable-ai.test";
  process.env.TEABLE_AI_API_KEY = "test-only-key";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.TEABLE_AI_API_BASE_URL;
  else process.env.TEABLE_AI_API_BASE_URL = originalBase;
  if (originalKey === undefined) delete process.env.TEABLE_AI_API_KEY;
  else process.env.TEABLE_AI_API_KEY = originalKey;
});

function mockAI(output: unknown, operation: "plan" | "briefing" = "plan") {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith("/models")) return Response.json({ defaults: { md: byokModel.model, lg: systemModel.model }, models: [byokModel, systemModel] });
    assert.equal(url, "https://teable-ai.test/v1/messages");
    const body = JSON.parse(String(init?.body));
    calls.push({ url, body });
    return Response.json({
      id: "test-message", type: "message", role: "assistant", model: systemModel.model,
      content: [{ type: "tool_use", id: "test-tool", name: operation === "plan" ? "submit_collection_plan" : "submit_executive_briefing", input: accountedResult(body,output) }],
      stop_reason: "tool_use", stop_sequence: null, usage: { input_tokens: 100, output_tokens: 100 },
    });
  };
  return calls;
}

test("browser mutations require the same origin before spending credits", async () => {
  const calls = mockAI(plan);
  for (const site of ["cross-site", "same-site", "none", null]) {
    const headers = new Headers({ "Content-Type": "application/json", Origin: "https://another-app.example.test" });
    if (site) headers.set("Sec-Fetch-Site", site);
    const response = await POST(new Request("https://tracegrid.example.test/api/intelligence", { method: "POST", headers, body: JSON.stringify({ operation: "plan", mission }) }));
    assert.equal(response.status, 403); assert.equal(calls.length, 0);
  }
  const allowed = await POST(new Request("https://tracegrid.example.test/api/intelligence", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://tracegrid.example.test", "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ operation: "plan", mission }) }));
  assert.equal(allowed.status, 200); assert.equal(calls.length, 1);
});

test("chooses a credit-powered model even when the default is BYOK", async () => {
  mockAI(plan);
  assert.deepEqual(await getCreditModel(), systemModel);
});

test("a rejected intelligence credential is not described as a brief outage and is not cached", async () => {
  let calls = 0;
  globalThis.fetch = async (_input, init) => { calls++; assert.equal(init?.cache, 'no-store'); return new Response('unauthorized', { status: 401 }); };
  await assert.rejects(getCreditModel, /rejected its credential/);
  await assert.rejects(getCreditModel, /rejected its credential/);
  assert.equal(calls, 2);
});

test("refuses to use a BYOK model when no system model is available", async () => {
  globalThis.fetch = async () => Response.json({ defaults: { lg: byokModel.model }, models: [byokModel] });
  await assert.rejects(getCreditModel, /No TraceGrid intelligence model/);
});

test("sends mission planning to the Teable proxy using the selected system model", async () => {
  const calls = mockAI(plan);
  const result = await generatePlan(mission);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.model, systemModel.model);
  assert.equal(result.billing, "tracegrid-axiomforge");
  assert.deepEqual(result.result, plan);
  assert.equal(result.mission.name, mission.name);
  assert(!JSON.stringify(result).includes("test-only-key"));
});

test("generates a briefing tied to existing evidence IDs", async () => {
  const calls = mockAI(briefing, "briefing");
  const result = await generateBriefing(mission);
  assert.equal(calls[0].body.model, systemModel.model);
  assert.equal(result.evidenceMode,'runtime-evidence');
  assert.equal(result.billing, "tracegrid-axiomforge");
  assert.deepEqual(result.result.findings[0].evidenceIds, ["e1"]);
});

test("rejects invented citations and unsupported supported findings", async () => {
  for (const ids of [["invented-record"], []]) {
    mockAI({ ...briefing, findings: [{ ...briefing.findings[0], evidenceIds: ids }] }, "briefing");
    await assert.rejects(() => generateBriefing(), /invalid evidence citation/);
  }
});

test("rejects incomplete generated data instead of showing a fabricated result", async () => {
  mockAI({ overview: "Incomplete plan" });
  await assert.rejects(() => generatePlan(mission));
});

test("validates mission scope, collection focus, and date order", () => {
  assert(!missionSchema.safeParse(emptyMission).success);
  assert(!missionSchema.safeParse({ ...mission, focus: [] }).success);
  assert(!missionSchema.safeParse({ ...mission, startDate: "2026-09-22", endDate: "2026-09-01" }).success);
  assert(missionSchema.safeParse(mission).success);
});

test("invalid HTTP requests do not make billable AI calls", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected AI request"); };
  for (const body of ["invalid-json", JSON.stringify({ operation: "plan", mission: emptyMission }), JSON.stringify({ operation: "unknown" })]) {
    const response = await POST(new Request("https://tracegrid.test/api/intelligence", { method: "POST", body }));
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});

test("unauthenticated requests and an unapproved account cannot spend Teable credits", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected AI request"); };
  const request = () => new Request("https://tracegrid.test/api/intelligence", { method: "POST", headers: { "x-user-email": AUTHORIZED_EMAIL }, body: JSON.stringify({ operation: "plan", mission }) });
  assert.equal((await securedPOST(request())).status, 401);
  const wrongAccount = createIntelligenceHandlers(async () => ({ subject: "wrong-account", email: "quintin@leveragelabe.ai", role: "administrator" }));
  assert.equal((await wrongAccount.POST(request())).status, 403);
  assert.equal(calls, 0);
});

test("returns a clear credit error without retrying a failed generation", async () => {
  let generations = 0;
  globalThis.fetch = async input => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith("/models")) return Response.json({ models: [systemModel] });
    generations++;
    return Response.json({ type: "error", error: { type: "billing_error", message: "Insufficient credits" } }, { status: 402 });
  };
  const response = await POST(new Request("https://tracegrid.test/api/intelligence", { method: "POST", body: JSON.stringify({ operation: "plan", mission }) }));
  assert.equal(response.status, 402);
  assert.match((await response.json()).error, /TraceGrid intelligence/);
  assert.equal(generations, 1);
});

test('Mission Conductor planning receives selected skill instructions and the scoped agent roster', async () => {
  const scopedMission = { ...mission, skillAssignments: [{ agentId: 'a1', skillIds: ['refract' as const, 'human-touch' as const] }] };
  const context: GenerationContext = { ...generationContext, configuration: resolveAgentConfiguration('a1', {}, scopedMission), agents: skillRoster(generationContext.agents, [], scopedMission) };
  const output = { ...plan, requirements: [{ ...plan.requirements[0], suggestedAgent: 'Mission Conductor', suggestedSkills: ['refract'] }] };
  const calls = mockAI(output); const result = await modelPlan(scopedMission, context);
  assert.deepEqual(result.result.requirements[0].suggestedSkills, ['refract']);
  const prompt = JSON.stringify(calls[0].body.messages); assert(prompt.includes('Refract')); assert(prompt.includes('Human Touch')); assert(prompt.includes('Compare the revision'));
  assert(prompt.includes('Velocity to $1'), 'The Mission Conductor holds every built-in skill under the locked command tool authority rule.');
  assert.equal(result.billing, 'tracegrid-axiomforge'); assert.match(String(calls[0].body.system), /never override.*permissions/);
});

test('planning cannot invent a skill assignment for its suggested agent', async () => {
  mockAI({ ...plan, requirements: [{ ...plan.requirements[0], suggestedAgent: 'Mission Conductor', suggestedSkills: ['notte'] }] });
  await assert.rejects(() => modelPlan(mission, generationContext), /not assigned/);
  assert(!missionSchema.safeParse({ ...mission, skillAssignments: [{ agentId: 'a1', skillIds: ['invented'] }] }).success);
});
