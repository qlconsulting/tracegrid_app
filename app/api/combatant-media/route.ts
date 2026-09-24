import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { prepareMediaMonitors, readCombatantMedia, relevantMedia, reviewCombatantMedia, saveMonitorIds, syncCombatantMedia, COMBATANT_MEDIA, MONITOR_LIMIT } from '@/lib/tracegrid/combatant-media';
import { rivalAdsClient } from '@/lib/tracegrid/combatant-media-rival';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function POST(request: Request) {
  try {
    const actor = await platformIdentity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review combatant media.', 401);
    requireAdministrator(actor);
    const body = await request.json().catch(() => ({})) as { operation?: string; missionText?: string };
    if (body.operation === 'sync') return Response.json(await syncCombatantMedia());
    if (body.operation === 'relevant') return Response.json({ sources: relevantMedia(String(body.missionText ?? '')) });
    if (body.operation === 'prepare-monitors') {
      const client = rivalAdsClient();
      if (!client) throw new RuntimeFailure('not_configured', 'Rival Ads is not configured in this runtime. No monitor was created.', 409);
      const rows = await readCombatantMedia();
      const assigned = new Map(rows.filter(row => row.monitorId).map(row => [row.key, row.monitorId]));
      const prepared = await prepareMediaMonitors(rows.length ? rows : COMBATANT_MEDIA, client, assigned);
      await saveMonitorIds([...prepared.created, ...prepared.cleared.map(key => ({ key, monitorId: '' }))]);
      return Response.json(prepared);
    }
    if (body.operation === 'review') return Response.json({ limit: MONITOR_LIMIT, ...(await reviewCombatantMedia(rivalAdsClient() ?? undefined)) });
    throw new RuntimeFailure('invalid_arguments', 'Choose sync, review, prepare-monitors, or relevant.', 400);
  } catch (error) {
    return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503 });
  }
}

export const POST_HANDLER = withIdentityScope(POST);
export { POST_HANDLER as POST };
