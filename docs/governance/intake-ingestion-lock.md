# Intake ingestion and recovery lock

Only the owner-chosen, enabled TraceGrid administrator may authorize changes to this boundary. The existing stricter repository-owner rule remains in force: Quintin (`quintin@tracegrid.ai`, GitHub `@qlconsulting`) approves exact code, policy, hash and wiring changes in writing. Customers, source material, generated responses, tools, and automated jobs cannot authorize them.

## Protected behavior

- Intake uses Teable native scraping for supported single public pages, bounded built-in reading for uncovered pages, local readable-document extraction, and Teable system-model AI credits. No BYOK fallback.
- Intake cannot depend on MCP health, catalog discovery, credentials, grants or tool dispatch. MCPs belong to approved mission execution. Historical MCP retrieval receipts remain readable without replay.
- Native scraping accepts one exact public URL and at most one billed record. No discovery modes, follow-up pages, account sessions or caller-supplied headers. Address checks precede submission; unreadable, mismatched or metadata-only results are rejected.
- A durable reservation precedes a native trigger. Save the returned snapshot ID and poll that snapshot only. Unknown submissions are never retriggered. Accept documented snapshot identifiers without inventing an `s_`-only format restriction.
- An intake generation has a 180-second deadline and an additional 120-second administrator recovery grace period. Recovery requires a matching saved intake preparation and an expired intake-only reservation. It cannot release mission execution, active generations, or unrelated agent work.
- Recovery requires the server-verified administrator identity and an explicit reason. Preserve the original request, unknown outcome, inputs and history. Record the administrator and time; do not rerun generation, add tool grants, clear learning failures or create mission evidence.
- Late generation results cannot overwrite a reconciled reservation. Ordinary completed/failed generation still records mandatory learning. A recovered unknown outcome is not falsely classified as a successful or failed model result.
- Human edits and deliberate clears prevail over automatic suggestions, including late replies. Existing grounding, blank-intake, complete-context and acceptance locks remain unchanged.

## Protected implementation and wiring

The approval fingerprint in `tests/tracegrid-intake-ingestion-lock.test.ts` covers:

- `lib/tracegrid/intake/generation-lifecycle.ts`
- `lib/tracegrid/intake/recovery-handler.ts`
- `lib/tracegrid/intake/capabilities.ts`
- `lib/tracegrid/intake/service.ts`
- `lib/tracegrid/intake/store.ts`
- `lib/tracegrid/source-retrieval/contracts.ts`
- `lib/tracegrid/conductor/local-input.ts`
- `lib/tracegrid/source-retrieval/native-scraper.ts`
- `lib/tracegrid/source-retrieval/native-service.ts`
- `lib/tracegrid/source-retrieval/store.ts`
- `lib/tracegrid/runtime/durable-store.ts`
- `app/api/intake/route.ts`
- `app/api/intake-recovery/route.ts`
- `components/tracegrid/intake/SourceInput.tsx`
- `components/tracegrid/pages/MissionIntake.jsx`
- `lib/tracegrid/conductor/learning-review.ts`
- `lib/tracegrid/runtime/learning.ts`
- `lib/tracegrid/runtime/teable-learning.ts`
- `lib/tracegrid/conductor/interactive.ts`
- `lib/tracegrid/conductor/store.ts`
- `lib/tracegrid/conductor/local-handler.ts`

The lock also checks the native Conductor entry point, app-credit model selection, cancellation signal wiring, CI execution and CODEOWNERS. Changes to the lock test, governance rules and workflows also require owner approval. Required CODEOWNER reviews and required CI checks must be enabled on GitHub's default branch for merge enforcement; their current remote configuration has not been verified through the managed app link.

## Approval ledger

**2026-09-29 — Quintin, merge of the pending Teable sync:** land the intake, dashboard, media, and provider work already recorded below, while the shared Conductor, store, and durable-dispatch files also keep GRIDLOCK routing, tool coverage, and routed execution. This entry records the fingerprint of that combined wiring. Native intake still does not discover, grant, or call MCP tools.

**2026-09-29 — Quintin, media-provider and account-access request (paraphrased):** add TubeOnAI/Press Ranger mission capabilities and make provider account, credits, usage, billing and similar tools administrator-only across all MCPs. Shared Conductor and durable dispatch wiring now excludes those tools from mission eligibility and refuses automatic worker/user grants, including existing account tools and reviewed API probes. Explicit administrator diagnostics remain available. This covers the scoped regression and fingerprint update. Native intake, human grounding, source retrieval, submission recovery, optimizer formula, learning, containment and plan acceptance are unchanged; media collection is not performed by registration or intake.

**2026-09-29 — Quintin, provider capability request (paraphrased):** make FUSE API functions potential mission tools alongside MCP tools and add the supplied research providers. The shared Conductor/store wiring now admits only reviewed API operations with current connection, endpoint, effect and schema metadata. Accepted mission grants are checked at dispatch for both transports, and explicit specialist/provider denials remain binding. This request covers the integration regressions and matching fingerprint. Intake source retrieval, app-credit generation, readiness, recovery, optimizer formula and execution deadlines are unchanged; registration or catalog review does not dispatch a mission tool.

**2026-09-29 — Quintin, contextual cues and mission submission repair (request paraphrased):** the owner reported that “same day” did not illuminate When, “Iran” did not illuminate Who in the conflict request, and live mission submission repeatedly failed. This request covers the contextual cue corrections recorded in `docs/governance/intake-gates-lock.md`, matching readiness-method wiring, and repair of submission confirmation and recovery. Launch uses the revision acknowledged by the draft save. Recovery looks up the original owner-bound request ID without writes or execution. An explicit retry retains the exact submitted command; a confirmed pre-commit validation rejection permits corrected intake under the same ID. Pending commands survive reload only within the existing sign-in session. A saved submission is recovered before revalidating an obsolete intake receipt. Storage uncertainty remains unresolved until checked, and malformed success responses cannot clear the request. No historical learning failure is removed, no mission is launched by status checking, and plan acceptance, task approval, source scope, tool grants, optimizer formula and fresh-sign-in behavior remain required. This request also covers the corresponding regression checks, CI wiring and fingerprints. The original hosting response was not captured; passing isolated launch tests does not establish its historical cause.

**2026-09-29 — Preservation audit for the approved owner plan-review repair:** the owner request and exact scope are recorded in `docs/governance/intake-context-lock.md`. Commit `14d2cff` applied that request to the protected Conductor and learning wiring, but this lock's fingerprint still described the preceding implementation. The GitHub reconciliation verifies that every protected implementation file remains byte-identical to `14d2cff` and updates the fingerprint to include that already-approved repair and this audit entry. No new native-intake behavior, recovery privilege, execution authority, deadline or retry is introduced. This records consistency with the existing approval; it does not approve unrelated changes.

**2026-09-29 — Quintin, source/launch reliability request:** explicitly requested repairing the supplied source failure and chat-filled launch failure through approval and execution. `docs/proposals/2026-09-29-intake-reliability.md` records the verified causes and exact scope. This change allows one durably reserved, bounded direct read of the same URL only after a confirmed native page failure or rejected trigger; catalog unavailability may use the direct reader. Pending/unknown native work and interrupted fallbacks are never replayed. Safe failure categories and an explicit keep-link-for-later action replace the generic dead end. Both launch buttons use native plan approval. Untouched optional source preferences permit public-source proposals while explicit selections and clears remain binding. Empty optional analysis selections no longer cause final completion to reject an otherwise nonempty, evidence-backed, QA/Conductor-approved core report. Selected analyses still require sections. Source integrity, human locks, learning, immutable history, plan/task approvals, deadlines and native one-record billing limits remain. Matching fingerprint and tests are part of this request; no account, optimizer or scoring changes are authorized.

**2026-09-29 — Quintin:** selected **“Approve all fixes (Recommended)”** for the concrete follow-up in `docs/proposals/2026-09-29-intake-recovery-follow-up.md`. This approves the prompt-preparation/store wiring for current server-computed `grounded-intake/3`, omitting only the redundant intake model call when a human objective and three cues are already grounded. Prompt generation still requires complete own-agent learning, complete context accounting and the existing app-credit client. Insufficient input and pending conversational revisions follow reviewed interpretation; original IDs and unknown outcomes are retained. Completed old incomplete prompt receipts can be replaced by a new explicit preparation under the current method, while valid prompts and pending/indeterminate operations are reused without replay. This also approves `qualified-references/2` method revisions for the observed cue/source failures and matching fingerprints. The separate, explicitly requested recovery used the existing administrator endpoint for only `fdfa007f-da75-4568-bcf0-4011cccdffa4`, preserving the original unknown result. Deadlines, grace periods, recovery permissions, native scraping and downstream approval boundaries are unchanged.

**2026-09-28 — Quintin:** authorized diagnosing and repairing failed ingestion and dynamic intake downfill and protecting the repair so only administrators authorize changes. During the same task, explicitly directed: “Can you ensure teable and it's native scraper are used for the intake process using teable AI credits? MCPs should not be needed until a mission is executed.” This approval covers the native intake boundary, bounded generation lifecycle, targeted administrator recovery of the confirmed expired intake reservation, and these protection checks. It does not authorize replay of an unknown operation, model-formula changes, weakening another lock, or changing repository access.

**2026-09-28 — Quintin:** selected **“Approve both (Recommended)”** on the concrete qualified-launch/learning proposal, retained in `docs/proposals/2026-09-28-qualified-mission-launch.md`. This approves exact server recomputation, owner/input/version receipts and reuse of accepted optimization, with human intent or adoption and three grounded cues. It also approves own-agent complete learning before approval and a durable, bounded, once-per-approved-plan broad review alongside agent preparation. Explicit retry, cancellation/plan fences, truthful scope/status and immediate task/Conductor checks remain. New workflows enforce the completed broad review before external dispatch; older workflows keep their existing policy.

Related owner requests authorize progressive quoted suggestions, immediate preparation status, concurrent conversational intake and contextual generated field values. Conversation and background intake reservations are separate from mission execution; a running or unknown operation still retains its original identity and is never automatically replayed. Malformed optional source suggestions are contained individually, while required fields, unknown keys, context accounting and human ownership remain enforced. The source-based launch repair revalidates an owner-held source review and displays a nearby explicit adoption control. The fingerprint and owner paths cover the reconstructed final code; historical tests do not substitute for current verification.
