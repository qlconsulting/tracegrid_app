import type { MethodRevision } from '../runtime/learning';
/** Reviewed repair for the recorded rtrvr timeout, not a blanket failure waiver.
 * The existing schema/argument/grant checks still authorize each call. New
 * failures are intentionally absent and will stop this method for review.
 */
export const publicReaderTimeoutRevision: MethodRevision = {
  approach: 'Read one public page through the currently approved direct MCP endpoint with bounded transport and invocation budgets',
  steps: [
    'Read mandatory agent and commander learning and validate the exact public URL contract',
    'Before task reservation, validate the fixed public-reader endpoint against current approved HTTPS origins; repeat at dispatch and refuse changed or credential-bearing destinations',
    'Inspect public DNS and redirects, discover the current reviewed tool schema and recheck grants before dispatch',
    'Pin proxyConfig.mode to none; do not inherit saved account proxies or accept custom routes, credentials, sessions or authToken arguments',
    'Allow 30 seconds for the public-page call, including its requested 20-second scrape, within a 60-second invocation and 180-second request',
    'Validate readable page content, persist provenance, and recover any committed terminal result before classifying a wrapper timeout',
    'Stop on success or uncertain dispatch; never replay an old request or automatically retry a timed-out call',
  ],
  validation: ['One exact public URL; no session, navigation, account or write operation', 'Denial pages are rejected; extracted claims remain unverified', 'Recover saved outcomes read-only; unknown outcomes remain uncertain'],
  revisionReason: 'The former 15-second MCP timeout was shorter than the 20-second scrape argument, and the 30-second invocation also included mandatory learning, discovery, dispatch checks and persistence. The revised budgets retain the timeout repair. A later destination rejection did not identify which approval or URL condition failed. The current direct provider path requires the fixed MCP endpoint and current app grant; source selection, reservation and dispatch now check its approved HTTPS origin. Missing or changed destinations still stop before a call. The reviewed proxy-capable schema uses explicit mode none, preventing saved account-route inheritance. This neither permits another endpoint nor claims a website is readable or an earlier uncertain invocation settled.',
  addressesFailures: ['c67ccb706a33ba1c77be62c705928d0d8c6ec9fcffd25fa50fbcac91e50549ff', '82d5844f2a9c14e4e232e49135eee9a5346ddfe5599ac92d3038ac1cf2c1734f', '3b4e4d4dbb9bafaebc2a5f0043349bca489dfb04170f654a9ebbc68bb71961b1', 'bf508e640a11b082712b5c39cf72571a0855181e8dea542bd3218aba1d6bfe27'],
};
