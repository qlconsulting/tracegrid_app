import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { readCombatantMedia, relevantMedia, mediaMonitorPlan } from '@/lib/tracegrid/combatant-media';
import { refuseBaselineWrite } from '@/lib/tracegrid/intelligence/contradictions';
import { rivalAdsClient, RIVAL_ADS_SECRET_ALIAS } from '@/lib/tracegrid/combatant-media-rival';

export const runtime = 'nodejs';
export const maxDuration = 60;
const command = z.discriminatedUnion('operation', [z.object({operation:z.enum(['status','sync','prepare-monitors','review'])}).strict(),z.object({operation:z.literal('relevant'),missionText:z.string().max(16000)}).strict()]);
async function post(request: Request) {
  try {
    const actor = await platformIdentity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to review combatant media.', 401);
    requireAdministrator(actor); assertSameOriginBrowserRequest(request);
    const raw=await request.text();if(raw.length>20000)throw new RuntimeFailure('invalid_arguments','The request is too large.',413);
    const body=command.parse(JSON.parse(raw));
    if(body.operation==='relevant')return Response.json({sources:relevantMedia(body.missionText)});
    const client=rivalAdsClient();
    if(!client)throw new RuntimeFailure('not_configured',`Grant ${RIVAL_ADS_SECRET_ALIAS} to TraceGrid before activation. No external changes were made.`,409);
    if(body.operation==='status'){
      const rows=await readCombatantMedia(),monitors=await client.listMonitors(),plan=mediaMonitorPlan(rows,monitors);
      return Response.json({workspace:await client.workspace?.(),rows:rows.length,monitors:monitors.length,kept:plan.kept.size,create:plan.missing.map(item=>({key:item.key,domain:item.domain})),retire:plan.retired.map(item=>({id:item.id,name:item.name,channel:item.channel})),activate:plan.inactive.map(([,item])=>item.id),assigned:rows.filter(item=>item.monitorId).length});
    }
    refuseBaselineWrite();
  } catch(error) {
    return Response.json({error:error instanceof z.ZodError?{code:'invalid_arguments',message:'Choose a supported Combatant Media operation.'}:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:error instanceof z.ZodError||error instanceof SyntaxError?400:503});
  }
}
export const POST=withIdentityScope(post);
