import { durableStore, platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";
import { RuntimeFailure } from "@/lib/tracegrid/runtime/contracts";
import { workspaceSchema } from "@/lib/tracegrid/runtime/persistence-types";
import { safeFailure } from "@/lib/tracegrid/runtime/sanitize";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function failure(error: unknown) { return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503 }); }
export async function GET() {
  try { const actor = await platformIdentity.authenticate(); if (!actor) throw new RuntimeFailure("authentication_required", "Sign in to load the workspace.", 401); return Response.json(await durableStore.workspace(actor)); } catch (error) { return failure(error); }
}
export async function PATCH(request: Request) {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") throw new RuntimeFailure("permission_denied", "Cross-site changes are not permitted.", 403);
    const actor = await platformIdentity.authenticate(); if (!actor) throw new RuntimeFailure("authentication_required", "Sign in to save the workspace.", 401);
    const text = await request.text(); if (text.length > 150000) throw new RuntimeFailure("invalid_arguments", "The workspace update is too large.", 413);
    let body: unknown; try { body = JSON.parse(text); } catch { throw new RuntimeFailure("invalid_arguments", "Send a valid workspace update.", 400); }
    const parsed = workspaceSchema.partial().strict().safeParse(body); if (!parsed.success) throw new RuntimeFailure("invalid_arguments", "The workspace update is invalid.", 400);
    return Response.json(await durableStore.saveWorkspace(parsed.data, actor));
  } catch (error) { return failure(error); }
}
