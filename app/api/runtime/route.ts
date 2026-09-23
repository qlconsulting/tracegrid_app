import { withIdentityScope } from "@/lib/tracegrid/runtime/identity-scope";
import { runtimeReadiness, runtimeService, configuredReadiness } from "@/lib/tracegrid/runtime/bootstrap";
import { runtimeRequestSchema } from "@/lib/tracegrid/runtime/service";
import { assertSameOriginBrowserRequest } from "@/lib/tracegrid/runtime/request-policy";
import { RuntimeFailure } from "@/lib/tracegrid/runtime/contracts";
import { safeFailure, sanitizeRuntimeResponse } from "@/lib/tracegrid/runtime/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function failure(error: unknown) {
  return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 502 });
}
async function get(request: Request) {
  try {
    if (new URL(request.url).searchParams.get("view") !== "registry") return Response.json(await runtimeReadiness());
    return Response.json(sanitizeRuntimeResponse({ registry: await runtimeService.registry(request), readiness: configuredReadiness }));
  }
  catch (error) { return failure(error); }
}
async function post(request: Request) {
  try {
    assertSameOriginBrowserRequest(request);
    // Authenticate before accepting registry edits or task IDs. No body field is an identity.
    await runtimeService.identity(request);
    const raw = await request.text();
    if (raw.length > 40000) throw new RuntimeFailure("invalid_arguments", "The request exceeds the allowed size.", 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { throw new RuntimeFailure("invalid_arguments", "Send a valid JSON request.", 400); }
    const parsed = runtimeRequestSchema.safeParse(input);
    if (!parsed.success) throw new RuntimeFailure("invalid_arguments", "The request does not match the operation contract. MCP access tokens belong only in the MCP connection settings.", 400);
    return Response.json(sanitizeRuntimeResponse(await runtimeService.command(parsed.data, request)));
  } catch (error) { return failure(error); }
}

export const GET = withIdentityScope(get);

export const POST = withIdentityScope(post);
