import { runtimeReadiness, runtimeService } from "@/lib/tracegrid/runtime/bootstrap";
import { runtimeRequestSchema } from "@/lib/tracegrid/runtime/service";
import { RuntimeFailure } from "@/lib/tracegrid/runtime/contracts";
import { safeFailure, sanitize } from "@/lib/tracegrid/runtime/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function failure(error: unknown) {
  return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 502 });
}
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("view") !== "registry") return Response.json(runtimeReadiness);
  try { return Response.json(sanitize(await runtimeService.registry(request))); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    // Authenticate before accepting registry edits or task IDs. No body field is an identity.
    await runtimeService.identity(request);
    const raw = await request.text();
    if (raw.length > 40000) throw new RuntimeFailure("invalid_arguments", "The request exceeds the allowed size.", 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { throw new RuntimeFailure("invalid_arguments", "Send a valid JSON request.", 400); }
    const parsed = runtimeRequestSchema.safeParse(input);
    if (!parsed.success) throw new RuntimeFailure("invalid_arguments", "The request does not match the operation contract. Raw credentials are not accepted.", 400);
    return Response.json(sanitize(await runtimeService.command(parsed.data, request)));
  } catch (error) { return failure(error); }
}
