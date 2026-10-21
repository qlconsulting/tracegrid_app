import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { BUILT_IN_SKILLS, skillIdSchema } from '@/lib/tracegrid/skills';
import sources from '@/lib/tracegrid/skill-sources.json';
export const dynamic = 'force-dynamic';
export const GET = withIdentityScope(async (request: Request) => {
  try {
    const actor = await platformIdentity.authenticate();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to view agent skills.', 401);
    requireAdministrator(actor);
    const id = skillIdSchema.safeParse(new URL(request.url).searchParams.get('id'));
    if (!id.success) throw new RuntimeFailure('invalid_arguments', 'Choose a built-in skill.', 400);
    return Response.json({ skill: BUILT_IN_SKILLS.find(skill => skill.id === id.data), documents: sources[id.data] }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (error) { return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503 }); }
});
