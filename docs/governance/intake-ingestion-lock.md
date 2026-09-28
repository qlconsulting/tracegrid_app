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
- `lib/tracegrid/source-retrieval/native-scraper.ts`
- `lib/tracegrid/source-retrieval/native-service.ts`
- `lib/tracegrid/source-retrieval/store.ts`
- `lib/tracegrid/runtime/durable-store.ts`
- `app/api/intake/route.ts`
- `app/api/intake-recovery/route.ts`
- `components/tracegrid/intake/SourceInput.tsx`
- `components/tracegrid/pages/MissionIntake.jsx`

The lock also checks the native Conductor entry point, app-credit model selection, cancellation signal wiring, CI execution and CODEOWNERS. Changes to the lock test, governance rules and workflows also require owner approval. Required CODEOWNER reviews and required CI checks must be enabled on GitHub's default branch for merge enforcement; their current remote configuration has not been verified through the managed app link.

## Approval ledger

**2026-09-28 — Quintin:** authorized diagnosing and repairing failed ingestion and dynamic intake downfill and protecting the repair so only administrators authorize changes. During the same task, explicitly directed: “Can you ensure teable and it's native scraper are used for the intake process using teable AI credits? MCPs should not be needed until a mission is executed.” This approval covers the native intake boundary, bounded generation lifecycle, targeted administrator recovery of the confirmed expired intake reservation, and these protection checks. It does not authorize replay of an unknown operation, model-formula changes, weakening another lock, or changing repository access.
