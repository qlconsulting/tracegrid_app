# Intake generation, source recovery, and optimization display — 2026-09-27

## Report and observed failures

The owner reported broken dynamic intake filling/capture, an optimizer button that did not visibly optimize the current mission, and unsuccessful ingestion links. Screenshots: `image-20260926-210311.png` and `image-20260926-210325.png`.

A read-only reconstruction of runtime revision 643 verified the journal manifest and chunk hashes before inspecting the saved operations. Recent cue/review requests were blocked by the mandatory learning gate. The relevant historical intake failures were:

- `intake:cues`, contract v5, key `2fa080f56b975d8f34e7269c29e7cdc64843593580dc68bf446ec59f6cd2339a`.
- `intake:review`, contract v6, key `cbf3637c2a76949f98fdcb1d55718a348e31c2eddcc35dc2a0689876e7635ab5`.

Those older records contain generic errors, so their exact provider failure cannot be reconstructed. Isolated calls to the current configured credit model reproduced concrete response problems: `suggestions` and `clearFields` at the root instead of inside `chatUpdates`, and an omitted `answer`. The old manually assembled tool schema also omitted the validator's string bounds.

The saved Sky News and AP retrievals were marked indeterminate even though their final provider invocations had subsequently recorded definite failures. `projectedSource` returned settled responses unchanged, so checking the saved request could never reveal those outcomes. The MCP call timeout was 15 seconds despite the reviewed rtrvr request allowing a 20-second scrape. The 30-second invocation also included learning, discovery, repeated grant checks and persistence.

The optimizer already generated an owner-locked execution brief. Its customer panel displayed only the endstate and generic explanation, hiding most mission-specific work.

## Repairs

- Derive the intake generation tool schema from the existing qualification schema. The response adapter relocates only unambiguous misplaced suggestion/clear fields. It does not change values, quotes, source authority, human ownership, readiness or evidence anchors. Missing presentation-only `answer` becomes an empty string because the unchanged grounding function always supplies the final answer itself. Conflicting copies and invalid semantic fields still fail validation.
- Give schema/model failures allowlisted diagnostics without storing provider bodies or secret-bearing error messages. Known rejected intake output can expose a retry; timeouts, unconfirmed outcomes and unknown source-review failures remain indeterminate.
- Document a substantive intake methodology revision against only the two reviewed historical failure keys. New failures still block under the unchanged learning policy. Historical request IDs never regenerate their operation.
- Add explicit **Retry intake preparation** and **Check saved intake preparation** controls. Retrying a confirmed blocked operation gets a new ID. Checking an uncertain operation reuses its original ID. Human edits and deliberate clears remain protected.
- Keep public retrieval bounded at 180 seconds, each invocation at 60 seconds, and the exact reviewed public-page MCP call at 30 seconds. Other MCP call budgets are unchanged. Document the rtrvr timeout repair against the exact reader and commander failure keys; unrelated failures are not waived.
- Prefer a durable terminal invocation over an outer wrapper timeout. Read-only recovery can recover both a saved source completion and a definite provider failure after a settled/expired request. Live leases and truly uncertain invocations stay pending. No recovery read dispatches, rewrites history or creates evidence.
- Show the optimizer's current endstate, source boundaries, planned agent lanes, context handling and gap checks. Use source display names, hide provider/tool details, scroll the result into view and recompute the preview from current edits. The original mission text and owner-locked formula remain unchanged. A visible brief is not agent execution or factual validation.
- Restore the owner-governance notice and customer role documentation removed by the platform-generated root `teable.md`. No locked formula, fingerprint, approval ledger or governed file changed.

## Live checks and their limits

The corrected intake request completed against the configured live model: four grounded cues, a ready objective, and suggestions for name, description, keywords, deliverable and search targets. The sample used the current Conductor foundation, skills, connected capability inventory and reviewed failure context. It did not create a production mission, intake operation, evidence record or learning entry.

The reported AP URL was checked with the actual granted reader, actual registered tool/schema, saved failure records and isolated in-memory journal/learning storage:

`https://apnews.com/article/russia-ukraine-war-drone-strikes-50b7029e3b2a46ce9b9e3f56004a6490`

Direct access returned HTTP 403. A first isolated reader check returned an invalid destination and was blocked. A subsequent bounded diagnostic returned the requested AP page, titled “Russia strikes Ukraine with missiles and drones | AP News,” with **7,742 characters**. The successful diagnostic dispatched once; replaying its saved request returned the same source without another provider call. No production state was written. This establishes one successful live extraction, not guaranteed website availability or factual validation. Sky News was not freshly retrieved in this verification.

## Regression verification

- **400 tests passed across 42 suite files** in the affected regression set: `test:tracegrid`, `test:mission-review`, chat intake, optimizer preview, mission submission, session workspaces, cancellation and GRIDICON lock suites; duplicate files removed.
- All four owner-governance locks remain intact.
- **Nine browser scenario groups passed.** Blocked intake retries use a new ID; uncertain checks retain the ID; supported fields fill automatically; manual names and deliberate blanks survive later suggestions. Desktop 1440px and mobile 390px pass without page errors or overflow.
- Browser: optimizer add/save/current-description edit/remove; current preview follows edits, original text remains intact, provider details stay hidden, and no collection starts.
- Browser: five URL/document/text scenarios cover blocked, uncertain and retrieved URLs, file extraction and direct-entry source review; saved request IDs and actual agent provenance are preserved.
- Scoped ESLint and whitespace checks pass. Full TypeScript still reports the same 28 existing diagnostics in credential helpers, governed prefill/grounding, GRIDICON, and older test types; changed files add none. This is not a clean project-wide typecheck.

These changes are for Preview and the saved source version. Publication requires a new request; the earlier authorization and version 107 release do not publish these subsequent repairs.
