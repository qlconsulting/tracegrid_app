# Yorby Account Spy

TraceGrid has a dedicated, unavailable registry entry for the user-supplied Anything API function `431dfc6b-5a91-409d-95b3-7d5e27b18598` at `https://anything.notte.cc/mcp`. Its intended use is social-media acquisition for a specific mission. It is not a general-purpose Anything API runner.

The intended Yorby team display name is **TraceGrid**. No team was created, and its actual `team_slug` was not inferred from the display name. Each future approved mission must identify its username, platform, tracked video count, refresh interval and confirmed team slug. Nothing selects a default creator, video count or schedule.

## What was verified

Public MCP initialization and `tools/list` expose `search`, `spec`, `build`, `run` and `publish`. The documented `run` envelope accepts `function_id` and `variables`, requires `Authorization: Bearer <NOTTE_API_KEY>`, and returns JSON. Public discovery does not prove authenticated execution access.

`spec` for the supplied ID returned `isError: true` with “Function … is not in the marketplace.” A marketplace search for “Yorby Account Spy” returned zero results. This does not prove that a private function is nonexistent. It does mean the specific function's authoritative variable names, types, platform casing, response schema, operating notes and duration could not be reviewed.

The local input contract is a **proposed mission interface**, based on the user's requested values. Its fields are `function_id` (fixed), and `variables.username`, `platform` (`tiktok` or `instagram`), `tracked_video_count`, `refresh_interval_days` and `team_slug`. These exact provider variable names and types remain unverified. All are explicit required values; unknown properties and different function IDs are rejected. The entry's source is `declared-mcp-function`, not verified function discovery.

## Installation and inspection

Under **Admin → Integrations → Supplied tool integrations**, the entry is named **Anything API · Yorby Account Spy**. Installation persists a separate connection and one unavailable `run` declaration. It is idempotent and never adopts an unrelated Anything API connection, registers `build`/`publish` or the unrestricted runner, grants tools, creates a mission, creates a team, or starts tracking.

**Inspect function** performs a bounded, public MCP initialization, tool-list read and `spec` lookup for only the pinned function ID. It sends no credentials and calls no acquisition, build, publish or scheduling operation. A newly accessible specification still requires review; inspection cannot enable execution or report authenticated readiness. Inspection persists an honest `Tool unavailable` status and diagnostic through the existing administrator runtime.

Suggested agents are Signal Monitor (`a4`) and Entity Research (`a7`), with no automatic assignment. The declaration has `available: false`, `effect: unknown` and `approvedForHarmlessTest: false`. Both the registry and adapter block execution, including a stale or forged registry entry marked available. Selecting an agent, skill or mission cannot bypass this boundary.

## Requirements before enabling execution

1. Obtain an authoritative specification for the supplied function under the intended Notte account, or receive an explicitly corrected function ID. Verify variable names/types, output schema, authenticated access, browser/profile requirements, tracking side effects, billing and maximum duration. Do not substitute a similar function automatically.
2. Confirm the actual Yorby slug for the TraceGrid team. Supply all creator/count/interval values from the individual mission.
3. Add and deploy a narrowly scoped Anything API worker route using the existing Netlify-held `NOTTE_API_KEY`. The current deployed worker and local worker mirror intentionally have **no Anything API route**. No deployment or credential change was made for this pending entry. Keep the function ID and reviewed variables restricted at both adapter and worker boundaries; do not expose the unrestricted `run`, `build` or `publish` tools.
4. Review the execution lifecycle against TraceGrid's bounded task/worker deadlines. Long or asynchronous runs need durable job reconciliation before enablement. A provider timeout is an indeterminate result, never permission to retry a potentially paid operation.
5. Replace the proposed contract with the reviewed one, preserve schema/revision grant invalidation, and explicitly assign the exact tool to the appropriate agent. Tracking or refresh-schedule changes require approval bound to that exact mission task.
6. Run only with complete authorized mission inputs, after the agent's mandatory scoped Success/Failure review and immediately-before-dispatch permission checks. Preserve the provider's actual structured output and provenance through the existing TraceGrid invocation/evidence/QA workflow. Never fabricate a JSON result or treat account metadata as collection.

This work performed no function execution, creator acquisition, browser session, tracking registration, refresh scheduling, new secret binding or tool grant. Existing Notte MCP and all other integrations remain separate.

## Verification record

The full TraceGrid suite passed **135 tests**. The production build completed, and lint reported zero errors with the existing generated warning. TypeScript checking reported only the four previously known platform authentication/credential errors.

Authenticated Preview installation and repeat installation confirmed one persisted unavailable declaration after reload. Public inspection returned the expected missing-specification blocker. Existing connections, tools, grants, tasks, invocations, evidence and conductor missions were unchanged. Desktop and 390px mobile checks found no browser runtime errors or horizontal overflow.

## References

- https://anything.notte.cc/docs/mcp-server
- https://anything.notte.cc/docs/run
- Live public MCP `tools/list`, `spec` and marketplace `search` responses for this request
