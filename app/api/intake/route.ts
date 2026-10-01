import { after } from 'next/server';
import { durableStore, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { createIntakeService } from '@/lib/tracegrid/intake/service';
import { createIntakeHandler } from '@/lib/tracegrid/intake/handler';
import { queueIntakeGeneration, type IntakeJob } from '@/lib/tracegrid/intake/runner';
import { continueIntake } from '@/lib/tracegrid/intake/runner-runtime';
import { createNativeSourceRetrievalService } from '@/lib/tracegrid/source-retrieval/native-service';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=210;
// Netlify ends a request after 60 seconds, so preparations run in its background function. Other hosts keep running after the reply.
const dispatch=async(job:IntakeJob)=>{if(process.env.NETLIFY==='true'||process.env.AWS_LAMBDA_FUNCTION_NAME){await queueIntakeGeneration(job);return;}after(()=>continueIntake(job));};
const handler=withIdentityScope(createIntakeHandler({authenticate:request=>platformIdentity.authenticate(request),store:durableStore,service:createIntakeService(durableStore),retrieval:createNativeSourceRetrievalService({store:durableStore}),dispatch}));
export const POST=handler;
export const GET=handler;
