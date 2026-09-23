import { createIntelligenceHandlers } from "@/lib/tracegrid/intelligence-handler";
import { platformIdentity } from "@/lib/tracegrid/runtime/bootstrap";

export const runtime = "nodejs";
export const maxDuration = 120;
export const { GET, POST } = createIntelligenceHandlers(request => platformIdentity.authenticate(request));
