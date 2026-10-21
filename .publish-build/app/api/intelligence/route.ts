import { createIntelligenceHandlers } from "@/lib/tracegrid/intelligence-handler";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";

export const runtime = "nodejs";
export const maxDuration = 120;
import { executeIntelligence } from '@/lib/tracegrid/intelligence-execution';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
const handlers = createIntelligenceHandlers(request => platformIdentity.authenticate(request),executeIntelligence);
export const GET = withIdentityScope(handlers.GET);
export const POST = withIdentityScope(handlers.POST);
