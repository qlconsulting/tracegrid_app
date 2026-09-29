# Contextual intake and submission recovery — 2026-09-29

## Request and scope

Quintin reported that the five-W indicators missed “same day” as When and Iran as Who in a conflict request, and that live mission submission repeatedly returned an unusable response. The corresponding screenshots are `image-20260929-112412.png` and `image-20260929-112738.png`.

This repair corrects the demonstrated cue and submission/recovery defects. It does not claim to have identified the historical hosting response's cause. No live mission, provider operation, collection, model generation, table migration or deployment was initiated during verification.

## Findings

- The saved Iran request passed mission-input validation and its serialized start command was approximately 23 KB, below the handler limit. Journal inspection found no new run for the reported attempt at the time of diagnosis.
- Replaying that saved request through the actual handlers and durable-store implementation, with all writes confined to an isolated in-memory journal, returned HTTP 200 and one accepted reservation. It produced no external invocations or live writes.
- Authenticated Preview browser checks returned JSON: HTTP 200 for mission listing and HTTP 400 for an intentionally invalid start command. This does not reproduce or retrospectively explain the original non-JSON response.
- Cue extraction excluded same-day wording and treated the country solely as geography. Request-chat fallback also copied only What, Where and When.
- Launch guessed the next workspace revision rather than using the save acknowledgement. “Check original submission” repeated POST, pending commands were lost on page reload, and definitive validation rejections stayed trapped in the uncertain-submission path. A syntactically valid but empty success response could clear the pending request before its mission ID was accessed.

## Resulting behavior

- Literal same-day wording, including space and typographic-hyphen variants, supplies When. Ordinary provide/prepare information requests are recognized. Media-source preferences are separated from the quoted topic.
- In a political/conflict request, the named country supplies both the requested country subject and geographic context. It is not a verified combatant or evidence of an event. Weather and tourism geography do not acquire Who. Countries are not mislabeled as organization search targets.
- Human cue edits and deliberate clears prevail. Generated/source-only intent still requires adoption. No Why or fixed dates are invented. The three-of-five threshold is unchanged. `grounded-intake/5` prevents obsolete incomplete deterministic receipts from concealing the revised result.
- Launch uses the revision returned by saving the draft. The client requires a saved mission ID before clearing a submission.
- `GET /api/missions?requestId=…` checks only the authenticated owner's original submission. It neither reserves nor advances a mission. Unknown/foreign IDs return no mission. History lookup selects the stored mission's workspace without adopting another sign-in's draft.
- Checking an unknown submission is distinct from explicitly retrying it. Retry uses the original request ID and exact serialized command. A server-confirmed pre-commit validation/permission rejection allows corrected intake under the same ID. Storage uncertainty is never classified as a definite rejection.
- Pending commands survive reload within their sign-in session. A new sign-in uses a distinct storage key. Recovery cannot automatically resume execution. Existing saved starts are recovered before revalidating obsolete preparation receipts; changed bodies cannot overwrite them.
- Unexpected API responses record only HTTP status, content type and redirect state in diagnostics; bodies, mission text, URLs and credentials are excluded.

## Preservation and governance

The optimizer formula source, runtime fingerprint, proof files, tool authority, mission containment, approval rules, current-session dashboard, native intake boundary and historical learning failures remain intact. The scoped owner request is recorded in the intake gate, intake ingestion and shared-workflow ledgers, with matching fingerprints. Submission/API-response regressions were added to CI.

The sandbox restart replaced uncommitted work with baseline `3c934ed`. The repair was reconstructed from the conversation and checkpointed before further verification; the final result remains one amended commit. The regenerated baseline had again omitted the existing owner-governance notice from `teable.md`. That notice was restored verbatim from `9b15fb8`; the SDK guidance was retained.

## Verification

182 unique server/unit tests passed:

- 37 contextual-cue, submission/API-response and workspace-session tests.
- 92 intake, refinement, generation-recovery, qualified-launch, source-reliability, dashboard and owner-plan preservation tests.
- 53 governance, optimizer, context, command-authority, mission-containment and split-operations tests. Three initial failures identified the omitted `teable.md` notice; all 13 tests in the affected suites passed after restoring it.

The browser suite passed 12 scenarios at desktop/mobile sizes: contextual Iran/same-day cues despite unavailable optional AI review; expired authentication; failed preparation; failed save; unknown start; recovery of an already-saved start; reload with an unknown start; malformed success; a corrected rejected start; a non-guessed save revision; and ordinary success. It also checked unauthenticated API JSON responses, navigation redirects and separate machine/OAuth routes. Browser mission/intake mutations used controlled responses, while server tests exercised actual handlers with isolated storage. An additional reload check asserts byte-identical retry bodies.

Changed application code passes ESLint and whitespace checks. Full TypeScript checking reports 23 diagnostics. Compiling the pre-change `3c934ed` sources through a read-only compiler overlay in the same environment produces byte-identical diagnostics: no new errors. Existing diagnostics remain in authentication, GRIDICON, platform credentials, intake typing and older test code.

Logs for this verification were written to `/tmp/tracegrid-context-launch-*.log`; these are temporary and may not survive another sandbox restart. This report records the durable results.

## Delivery limits

The repair is saved for Preview and has not been published. The prior managed GitHub delivery problem is a separate unresolved task; this commit is not evidence of successful remote delivery. The original hosting response's cause remains unverified. No live collection or end-to-end provider success is claimed.
