import { mcpBrowserOAuthHandlers } from '@/lib/tracegrid/runtime/mcp-oauth-bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=120;
export const GET=withIdentityScope(mcpBrowserOAuthHandlers.callback);
