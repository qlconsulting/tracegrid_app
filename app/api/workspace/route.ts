import { administrativeView } from '@/lib/tracegrid/runtime/customer-view';
import { customerSources } from '@/lib/tracegrid/source-retrieval/presentation';
import { INTAKE_BODY_LIMIT } from '@/lib/tracegrid/intake/source-content';
import { readConductorBody } from '@/lib/tracegrid/conductor/auth';
import { z } from 'zod';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { durableStore, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { workspacePatchSchema } from '@/lib/tracegrid/runtime/persistence-types';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store'};
const updateSchema=z.object({patch:workspacePatchSchema,revision:z.number().int().nonnegative()}).strict();
const resetSchema=z.object({action:z.literal('reset'),revision:z.number().int().nonnegative()}).strict();
function failure(error:unknown){return Response.json({error:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:error instanceof z.ZodError?400:503,headers});}
async function get(request:Request){try{const actor=await platformIdentity.authenticate();if(!actor)throw new RuntimeFailure('authentication_required','Sign in to load the workspace.',401);const data=new URL(request.url).searchParams.get('view')==='history'?await durableStore.workspaceHistory(actor):await durableStore.workspace(actor);return Response.json(administrativeView(actor)?data:customerSources(data),{headers});}catch(error){return failure(error);}}
async function mutate(request:Request){try{
  assertSameOriginBrowserRequest(request);const actor=await platformIdentity.authenticate();if(!actor)throw new RuntimeFailure('authentication_required','Sign in to save the workspace.',401);
  const reply=(data:unknown)=>Response.json(administrativeView(actor)?data:customerSources(data),{headers});
  // Bound the full draft, including extracted text, editable source cues and optional prompt artifacts.
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await readConductorBody(request,INTAKE_BODY_LIMIT));
  let body:unknown;try{body=JSON.parse(text);}catch{throw new RuntimeFailure('invalid_arguments','Send a valid workspace update.',400);}
  if(request.method==='POST'){const input=resetSchema.parse(body);return reply(await durableStore.resetWorkspace(actor,input.revision));}
  const input=updateSchema.parse(body);return reply(await durableStore.saveWorkspace(input.patch,actor,input.revision));
}catch(error){return failure(error);}}
export const GET=withIdentityScope(get);
export const PATCH=withIdentityScope(mutate);
export const POST=withIdentityScope(mutate);
