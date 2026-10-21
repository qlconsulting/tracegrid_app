import {durableStore,platformIdentity} from '@/lib/tracegrid/runtime/bootstrap';
import {withIdentityScope} from '@/lib/tracegrid/runtime/identity-scope';
import {RuntimeFailure} from '@/lib/tracegrid/runtime/contracts';
import {safeFailure,sanitize} from '@/lib/tracegrid/runtime/sanitize';
export const dynamic='force-dynamic';
export const maxDuration=120;
export const GET=withIdentityScope(async(request:Request)=>{try{const actor=await platformIdentity.authenticate(request);if(!actor)throw new RuntimeFailure('authentication_required','Sign in to review learning.',401);return Response.json(sanitize(await durableStore.learningTables(new URL(request.url).searchParams.get('agentId')??'',actor)));}catch(error){return Response.json({error:safeFailure(error)},{status:error instanceof RuntimeFailure?error.status:503});}});
