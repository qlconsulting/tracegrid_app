import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getCreditModel, IntelligenceError } from "@/lib/tracegrid/ai";
import { missionSchema } from "@/lib/tracegrid/intelligence-types";

import type { Identity } from "./runtime/contracts";
import { requireAdministrator } from "./runtime/engine";
import { RuntimeFailure } from "./runtime/contracts";
import { safeFailure } from "./runtime/sanitize";
import { assertSameOriginBrowserRequest } from "./runtime/request-policy";

const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("plan"), mission: missionSchema }),
  z.object({ operation: z.literal("briefing"), mission: missionSchema.optional() }),
]);

function failure(error: unknown) {
  if (error instanceof RuntimeFailure) return Response.json({ error: safeFailure(error).message }, { status: error.status });
  if (error instanceof IntelligenceError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof Anthropic.APIError) {
    const status = error.status === 402 ? 402 : error.status === 429 ? 429 : 503;
    const message = status === 402
      ? "TraceGrid intelligence is unavailable right now. Please try again shortly."
      : status === 429
        ? "TraceGrid intelligence is temporarily rate limited. Please try again shortly."
        : "TraceGrid intelligence could not complete this request. Please try again shortly.";
    return Response.json({ error: message }, { status });
  }
  console.error("TraceGrid AI request failed", { name: error instanceof Error ? error.name : "UnknownError" });
  return Response.json({ error: "The AI response could not be completed. Please try again." }, { status: 502 });
}

export function createIntelligenceHandlers(authenticate: (request?: Request) => Promise<Identity | null>, execute?: (operation: 'plan'|'briefing', mission: z.infer<typeof missionSchema>|undefined, actor: Identity) => Promise<unknown>) {
async function authorize(request?: Request) {
  const identity = await authenticate(request);
  if (!identity) throw new RuntimeFailure("authentication_required", "Sign in with the authorized TraceGrid account before using TraceGrid intelligence.", 401);
  requireAdministrator(identity);
  return identity;
}
async function GET(request?: Request) {
  try {
    await authorize(request);
    const model = await getCreditModel();
    return Response.json({ enabled: true, billing: "tracegrid-axiomforge", modelLabel: model.label });
  } catch (error) { return failure(error); }
}

async function POST(request: Request) {
  let input: z.infer<typeof requestSchema>;
  try {
    const body = await request.text();
    if (body.length > 16000) return Response.json({ error: "The mission description is too long." }, { status: 413 });
    const parsed = requestSchema.safeParse(JSON.parse(body));
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the mission details." }, { status: 400 });
    input = parsed.data;
  } catch {
    return Response.json({ error: "Send a valid mission request." }, { status: 400 });
  }

  try {
    assertSameOriginBrowserRequest(request);
    const actor = await authorize(request);
    if (!execute) throw new RuntimeFailure('learning_unavailable','Mandatory learning executor is unavailable.',503);
    const result = await execute(input.operation,input.mission,actor);
    return Response.json(result);
  } catch (error) { return failure(error); }
}
return { GET, POST };
}
