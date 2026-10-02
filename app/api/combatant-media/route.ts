import { z } from 'zod';
import { platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { prepareMediaMonitors, readCombatantMedia, relevantMedia, reviewCombatantMedia, syncCombatantMedia, mediaMonitorPlan, MONITOR_LIMIT } from '@/lib/tracegrid/combatant-media';
import { rivalAdsClient, RIVAL_ADS_SECRET_ALIAS } from '@/lib/tracegrid/combatant-media-rival';

export const runtime = 'nodejs';
export const maxDuration = 60;
const command = z.discriminatedUnion('operation', [z.object({operation:z.enum(['status','sync','prepare-monitors','review'])}).strict(),z.object({operation:z.literal('relevant'),missionText:z.string().max(16000)}).strict()]);
let changing = false;
async function post(request: Request) {
  let lock = false;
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
    if(changing)throw new RuntimeFailure('task_busy','A Combatant Media update is already running. Check its result before repeating it.',409);
    changing=true;lock=true;
    if(body.operation==='sync')return Response.json(await syncCombatantMedia());
    if(body.operation==='prepare-monitors'){
      const rows=await readCombatantMedia();return Response.json(await prepareMediaMonitors(rows,client,new Map(rows.filter(row=>row.monitorId).map(row=>[row.key,row.monitorId]))));
    }
    const rows=await readCombatantMedia(),plan=mediaMonitorPlan(rows,await client.listMonitors());
    if(plan.missing.length||plan.retired.length||plan.inactive.length||rows.some(row=>plan.kept.get(row.key)?.id!==row.monitorId))throw new RuntimeFailure('not_configured','Finish monitor activation and confirm all 77 saved assignments before daily review.',409);
    return Response.json({limit:MONITOR_LIMIT,...await reviewCombatantMedia(client)});
  } catch(error) {
    return Response.json({error:error instanceof z.ZodError?{code:'invalid_arguments',message:'Choose a supported Combatant Media operation.'}:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:error instanceof z.ZodError||error instanceof SyntaxError?400:503});
  } finally { if(lock)changing=false; }
}
export const POST=withIdentityScope(post);
