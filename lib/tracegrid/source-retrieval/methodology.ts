import type { MethodRevision } from '../runtime/learning';
/** Reviewed repair for the recorded rtrvr timeout, not a blanket failure waiver.
 * The existing schema/argument/grant checks still authorize each call. New
 * failures are intentionally absent and will stop this method for review.
 */
export const publicReaderTimeoutRevision: MethodRevision = {
  approach: 'Read one reviewed public page with a 30-second transport budget and a 60-second invocation budget',
  steps: [
    'Read mandatory agent and commander learning and validate the exact public URL contract',
    'Inspect public DNS and redirects, discover the current reviewed tool schema and recheck grants before dispatch',
    'Allow 30 seconds for the public-page call, including its requested 20-second scrape, within a 60-second invocation and 180-second request',
    'Validate readable page content, persist provenance, and recover any committed terminal result before classifying a wrapper timeout',
    'Stop on success or uncertain dispatch; never replay an old request or automatically retry a timed-out call',
  ],
  validation: ['One exact public URL; no session, navigation, account or write operation', 'Denial pages are rejected; extracted claims remain unverified', 'Recover saved outcomes read-only; unknown outcomes remain uncertain'],
  revisionReason: 'The former 15-second MCP timeout was shorter than the 20-second scrape argument, and the 30-second invocation also included mandatory learning, discovery, dispatch checks and persistence. The revised bounded transport/request budgets and durable terminal-outcome projection address that mismatch. This does not claim the provider will return content or settle the earlier uncertain invocation.',
  addressesFailures: ['c67ccb706a33ba1c77be62c705928d0d8c6ec9fcffd25fa50fbcac91e50549ff', '82d5844f2a9c14e4e232e49135eee9a5346ddfe5599ac92d3038ac1cf2c1734f'],
};
