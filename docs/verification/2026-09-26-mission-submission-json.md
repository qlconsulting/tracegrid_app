# Mission submission and JSON responses — 2026-09-26

## Report and reproduction

The owner reported `Unexpected token '<', "<!DOCTYPE "... is not valid JSON` when clicking Run mission with five grounded descriptors.

On both published version 101 and Preview, a request without a valid session to `/api/intake` or `/api/missions` followed a 307 redirect to `/login`, then returned HTTP 200 `text/html` beginning with `<!DOCTYPE`. Intake preparation, draft saves and mission commands parsed responses directly with `response.json()`. This independently reproduces the reported error shape; the owner's specific browser session was not accessed.

The complete five-W regression also exposed a separate receipt issue: `applyChatPrefill` appends suggested `searchTargets` after existing object fields, while HTTP schema parsing restores schema field order. Hashing those two property orders differently rejected otherwise identical, ready input. No grounded field value differed.

## Corrections

- Protected API requests receive HTTP 401 JSON with `authentication_required`, private no-store caching and no login redirect. Page navigation retains the native redirect. Public OAuth callbacks, the exact machine-authenticated Conductor route, and normal authenticated authorization remain intact.
- A shared response reader checks status, redirect and content type before accepting JSON. It gives bounded, actionable messages for HTML error pages, malformed data, oversized requests, rate limits and timeouts. It preserves structured validation messages and source recovery details without exposing upstream HTML.
- Intake review/polling, mission readiness/commands/status, workspace saves/loads, intelligence requests and runtime reads use that reader. A rejected session opens the existing dismissible recovery panel with a draft download and explicit sign-in link. No forced navigation or automatic mission replay occurs.
- An unconfirmed mission start retains its original command/request ID. A rapid response after a draft save no longer loses the error message to the workspace revision effect.
- Prepared review digests use the same mission schema ordering as HTTP submission. Store comparisons accept the validated shape and preserve exact legacy digest matches. Every field covered by the existing governed snapshot remains covered. Changed objective, search targets and descriptor inputs still require review. Historical records are not rewritten.
- All governed intake gate files, contract versions and lock hashes remain unchanged. The same requirements still apply; AxiomForge prompt generation remains optional.

## Verification

- **77 tests passed** across API response handling, complete five-W HTTP review/save/submission, intake grounding and suggestions, search hints, session isolation, preview boundaries, cancellation and the governance lock.
- The complete submission test uses actual intake and mission handlers with an in-memory journal and controlled model output. It reserves one mission, rejects changed receipt inputs, reuses the saved review and returns the same mission on repeated submission. No external collection or optional prompt runs.
- **Six new Chromium groups passed:** missing/invalid-session API behavior plus page/callback separation; expired-session draft download; HTML review failure; HTML save failure; unconfirmed start followed by the same original request; successful five-W review/save/start.
- All **seven cancellation browser scenarios** and the existing standalone/mobile/embedded fresh-session browser suite passed. Fixtures use real Preview authentication and controlled API data; no live mission writes or model/provider operations were made.
- Scoped ESLint and whitespace checks passed.
- Full-project TypeScript checking still reports 30 pre-existing diagnostics outside the changed implementation and tests, including generated credential helpers, GRIDICON, governed intake and earlier OAuth narrowing. This is not a clean full-project type-check claim.

## Release checks

Use the managed publish workflow and verify the final deployment status and saved/published versions. Confirm that unauthenticated GET/POST requests on the live mission APIs return 401 JSON without a redirect and that normal page sign-in remains reachable. These production probes cannot create or run a mission because no authenticated session is supplied.
