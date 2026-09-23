import { withIdentityScope } from "@/lib/tracegrid/runtime/identity-scope";
import { z } from "zod";
import { durableStore, platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";
import { RuntimeFailure } from "@/lib/tracegrid/runtime/contracts";
import { assertSameOriginBrowserRequest } from "@/lib/tracegrid/runtime/request-policy";
import { safeFailure } from "@/lib/tracegrid/runtime/sanitize";
export const dynamic = "force-dynamic";
import { methodologySchema } from '@/lib/tracegrid/runtime/validation';
const section = z.enum(['rag', 'specification', 'prompt', 'documentation', 'skills', 'learningMethod']);
const document = z.object({ document: z.string().max(64000), attachments: z.array(z.object({ name: z.string().min(1).max(200), content: z.string().max(32000) }).strict()).max(3) }).strict();
const skills = z.object({ skills: z.array(z.string().min(1).max(120)).max(40), details: z.record(z.object({ description: z.string().max(2000).optional(), markdown: z.string().max(16000).optional() }).strict()) }).strict();
function failure(error: unknown) { return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503 }); }
async function get(request: Request) {
  try {
    const actor = await platformIdentity.authenticate(); if (!actor) throw new RuntimeFailure("authentication_required", "Sign in to load agent configuration.", 401);
    const selected = section.safeParse(new URL(request.url).searchParams.get("section")); if (!selected.success) throw new RuntimeFailure("invalid_arguments", "Choose a supported configuration section.", 400);
    return Response.json(Object.fromEntries((await durableStore.agentConfigurations(actor)).map(agent => [agent.id, agent.configuration[selected.data] ?? null])));
  } catch (error) { return failure(error); }
}
async function patch(request: Request) {
  try {
    assertSameOriginBrowserRequest(request);
    const actor = await platformIdentity.authenticate(); if (!actor) throw new RuntimeFailure("authentication_required", "Sign in to save agent configuration.", 401);
    const text = await request.text(); if (text.length > 100000) throw new RuntimeFailure("invalid_arguments", "Keep each agent configuration under 100 KB.", 413);
    let body: unknown; try { body = JSON.parse(text); } catch { throw new RuntimeFailure("invalid_arguments", "Send a valid configuration.", 400); }
    const input = z.object({ agentId: z.string().min(1).max(100), section, value: z.unknown() }).strict().safeParse(body);
    if (!input.success) throw new RuntimeFailure("invalid_arguments", "The configuration request is invalid.", 400);
    const checked = (input.data.section === 'skills' ? skills : input.data.section === 'learningMethod' ? methodologySchema : document).safeParse(input.data.value);
    if (!checked.success) throw new RuntimeFailure("invalid_arguments", "Check the configuration length and supported text attachments.", 400);
    await durableStore.saveAgentConfiguration(input.data.agentId, input.data.section, checked.data, actor);
    return Response.json({ saved: true, value: checked.data });
  } catch (error) { return failure(error); }
}

export const GET = withIdentityScope(get);

export const PATCH = withIdentityScope(patch);
