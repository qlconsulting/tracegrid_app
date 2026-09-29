# Research service integration — 29 September 2026

The supplied Keenable, Off-Nadir Delta, arXiv and Springer Nature documentation and credentials were integrated into TraceGrid's administrator-managed catalog. Six connections were explicitly installed through the authenticated administrator API. Listing credentials or refreshing the catalog does not install anything or grant agents tools.

## Persisted live checks

| Connection | Available operations | Check completed (UTC) | Check performed |
| --- | ---: | --- | --- |
| Keenable MCP | 2 | 17:03:17.800 | Initialize and discover search/fetch tools |
| Keenable REST | 2 | 17:03:43.547 | Verify the shared credential through MCP discovery; no paid REST search/fetch |
| Off-Nadir Delta MCP | 17 | 17:03:26.826 | Initialize and discover reviewed tools |
| arXiv API | 1 | 17:03:52.485 | Read metadata for one specified publication |
| Springer metadata API | 1 | 17:04:08.644 | Read one metadata record |
| Springer open-access API | 2 | 17:04:19.150 | Read one open-access metadata record |

All six returned HTTP 200 and Connected through the app's actual adapters. After the sandbox restart, an authenticated read at **2026-09-29T17:09:32.423Z** confirmed all six persisted statuses and original check timestamps without repeating external calls. arXiv requires no key; the other connections recognize their existing app grants. The supplied replacement Keenable key was securely rotated earlier in this request; no secret values are committed.

Earlier direct verification also confirmed Off-Nadir's free usage endpoint and both Springer metadata endpoints. The Springer probe was limited to DOI `10.1038/s41598-020-79929-0`; arXiv used `0704.0001` with a one-record limit. These checks establish the tested access, not unlimited quota or every subscription entitlement.

## Behavior and boundaries

- Keenable supports MCP search/fetch plus a bounded REST subset. Connection checking uses catalog discovery rather than spending search/fetch credits. Public page fetches validate HTTPS URLs and public DNS before dispatch.
- Off-Nadir retains 17 of 21 discovered tools. `create_watch`, `update_watch`, `delete_watch` and `add_note` are excluded. Only `get_usage` is marked suitable for a harmless test; discovery does not execute it.
- arXiv returns readable publication titles, abstracts and metadata, preserving the original Atom XML. Known arXiv links are upgraded from HTTP to HTTPS. Requests are serialized, with at least three seconds after each completed response before the next request **within one server process**. A shared queue is still required if multiple workers/deployments use arXiv concurrently; this code does not claim distributed coordination.
- Springer metadata and open-access services have separate connection IDs and credential aliases despite sharing a host. Open-access JSON is metadata; JATS is a distinct full-text operation limited to one record. Subscription `/xmldata` access is excluded because it requires a separate agreement/metric.
- Springer query authentication is injected only by the server network layer, only for GET on three fixed reviewed paths. Caller credential URLs remain rejected; redirects are not followed; returned credential echoes are sanitized.
- XML parsing is bounded, refuses entity declarations, preserves original XML and preserves mixed-content order in readable JATS. Full-text JATS was tested with controlled XML, not a new live full-text request.
- No mission was started, no agent tool grants were added, and no paid Keenable search/fetch or Off-Nadir research query was run. Existing plan approval, task approval, cancellation, provenance and account boundaries remain in effect. Native intake continues using its existing services.

## Verification

**99/99 tests passed** across eight files after restoring dependencies following the restart (11,031.830286 ms, no failures/skips/cancellations):

- `tracegrid-research-providers.test.ts`
- `tracegrid-direct-providers.test.ts`
- `tracegrid-providers.test.ts`
- `tracegrid-direct-boundaries.test.ts`
- `tracegrid-provider-credentials.test.ts`
- `tracegrid-client-controls.test.ts`
- `tracegrid-mcp.test.ts`
- `tracegrid-runtime.test.ts`

Coverage includes fixed credential destinations, rejected caller keys, provider filtering, public fetch bounds, XML ordering and entity rejection, explicit bounded checks, dispatch revocation, separate same-host connections, manual-only setup, arXiv serialization, and existing account/runtime protections. Targeted lint and whitespace checks passed. A final focused rerun covers the last contract alignment with the already registered Keenable REST operation.

The restart retained implementation files as uncommitted changes but replaced the previous checkpoint history and removed temporary artifacts. Dependencies were restored using pnpm. Persisted connections were inspected rather than recreated or rechecked externally.

No full-project build/typecheck, live JATS full-text call, complete mission execution, distributed arXiv pacing verification or publication is claimed. The implementation is saved in Preview; publication was not run.
