# Intake source and chat repair — proposed protected change

Status: Quintin selected **“Approve complete repair (Recommended)”** for this exact proposal on 2026-09-30, including the intake-only learning exception and matching governance updates. The repair and matching approval ledgers, protected helper coverage and fingerprints are installed. Live chat and public-source review completed successfully. The approved source was recovered byte-for-byte after the sandbox restart.

## Confirmed causes

The supplied Times of Israel article returned HTTP 403. Native catalog discovery did not find a supported collector for that exact page. The direct reader's recoverable errors inherited from `Error`, so runtime sanitization reduced the denial to a generic failure. A refusal is not article content and cannot be marked reviewed.

Saved intake operations and Conductor learning records show a separate chat failure: prior malformed responses triggered mandatory method-failure enforcement before subsequent intake model calls. A single historical failure could stop later source reviews, background cues and chat preparation until another code revision addressed its key. The affected requests did not reach the model.

Browser verification also reproduced an import defect: intake optimization imports provider metadata, which imported server validation and `node:crypto`. The browser bundle could not resolve that module.

## Compatible fixes already applied in Preview

Shared Equibles/World Monitor metadata is now separate from server validation. Tool names, contracts, permission rules and evidence policy retain their values. The actual Preview intake opens on desktop and mobile without client errors or horizontal overflow, starts blank, and sends no intake preparation requests on opening.

The direct reader now preserves its recoverable failure category through sanitization. Public notices distinguish website denial, unfinished retrieval, malformed model output, prior-learning blocking and uncertain responses. These changes do not claim that the refused article was read.

The managed copies of `teable.md` and the root Mission Tool Map schema matched commit `6863879`; their regenerated workspace versions were restored from those authoritative bytes. No live table columns were altered.

## Exact protected repair proposed for approval

1. Treat historical failures as guidance for Conductor `a1` only when the current signed-in user or administrator owns a matching saved, running intake preparation. Match the request ID, operation/phase and exact input digest. Supported phases are `intake:review`, `intake:cues`, `intake:source-review` and `intake:prompt`; prompt/optimization preparations retain their permitted phase pairs. Recheck the reservation before reserving the cognitive run and before generation. A missing, changed, foreign or completed reservation does not receive the exception. Worker execution does not receive it.
2. Continue reading the full required learning tables, passing prior successes/failures into preparation and recording new outcomes. Keep failed and uncertain original requests, source history and learning entries. Mission execution retains its current failure enforcement, approvals, scopes, revocation checks and tool containment. Learning storage unavailability still prevents generation.
3. Align intake response instructions and schemas: omitted descriptors/objective/objectiveQuote mean unknown for chat and background cues. Explicitly malformed values, unknown fields, ungrounded quotes and invalid accounting still fail validation. Readiness remains server-computed.
4. Supply an explicit field/reference accounting template, the actual reference IDs and permitted uses, plus bounded scope-checked quote examples. The existing complete-context, reference eligibility, quote and mission-scope validators remain unchanged and decide acceptance.
5. Allow intake chat the same bounded structured-completion mechanism already used for plan discussion: after a completed text-only answer, one output-only continuation can format that answer and its accounting. It cannot repeat context reads or retry an uncertain model request. Background source/cue preparation has no chat tools.
6. Bound browser requests: source URL 65 seconds, upload 90 seconds, preparation POST 215 seconds, saved-result GET 30 seconds, and polling has both attempt and time limits. Preserve the original request identity after uncertain delivery. Check its saved result before resubmission; reject mismatched IDs, operations and incomplete successful payloads. A confirmed blocked preparation permits a new explicit attempt. A confirmed missing request permits explicit resubmission under its retained ID. Server generation and administrator recovery deadlines remain unchanged.
7. Provide **Retry request review** and **Check saved request review** controls beside chat errors. Retain the submitted text without adding it twice. Saved-result checks use the original snapshot, while manual edits and deliberate clears keep precedence over late replies. Source text fallback, optional prompt generation, visible optimization proposals, explicit acceptance and mission submission keep their existing boundaries.
8. Add the regression suite to the normal test script and governance CI. Following approval, record this exact scope in the relevant ledgers and update the ingestion/context/CI fingerprints. Extend owner protection to the new reservation, request-recovery and accounting helpers. The Axiom Forge formula and scoring algorithms do not change.

## Candidate location and exact review artifact

- Base: `6863879` (`Add and verify Equibles financial research tools`). A fresh managed-source export matched its tracked source before compatible repairs were applied.
- Isolated candidate: `/home/agent/workspace/outputs/intake-repair-review`.
- Complete candidate patch: `/home/agent/workspace/outputs/intake-repair-complete.patch`.
- Remaining protected patch: `/home/agent/workspace/outputs/intake-repair-protected.patch`.
- Recovery source archive: `/home/agent/workspace/outputs/intake-repair-candidate.tar.gz`.
- File hashes and patch hashes: `/home/agent/workspace/outputs/intake-repair-manifest.json`.
- Complete patch SHA-256: `decc55c78ff531efd84677be891c64458272c9fc5c88dfa8ff5a45fb532896f8`.
- Remaining protected patch SHA-256: `f31a881f1e83396cd23bf1bbf1da933f6ba2a8a54ebdbab2c8da3e67291e4e73` (17 files).

The remaining patch changes `GroundedRequest`, `SourceInput`, AI response instructions/accounting, the response adapter, the durable learning boundary, learning policy, the new helper modules, focused regressions, package scripts and CI. Approval includes the corresponding ledger/hash updates and extending protection to the new helpers; it does not authorize unrelated algorithm or account changes.

## Verification and limitations

The isolated source passed the 14 desktop/mobile browser scenarios for blank intake, source/chat prefill, human edits and clears, prompt generation, optimization proposal/discard/acceptance, plan conversation, blocked-review retry, lost-response lookup and source-denial fallback. These use actual components and services with an isolated journal and controlled model replies. They perform no production model or provider calls.

The installed repair passed 667 server checks, including every approval fingerprint, plus 14 desktop/mobile browser scenarios. Before approval, three fingerprint assertions correctly kept the isolated candidate outside the app. The owner then approved this proposal, and the corresponding ledgers, checksums and helper coverage were updated together.

The applied compatible repairs separately passed 98 source/provider/governance checks in the actual app workspace, including every current approval lock.

Lint has zero errors and six existing warnings in the candidate. TypeScript reports the same 23 diagnostic locations and codes as the previous baseline, with no new diagnostics; union-member display ordering differs. This is not a clean project-wide typecheck.

Actual Preview verification confirms HTTP 200, blank input, no client errors, no overflow and zero automatic intake POSTs at both viewport sizes. The approved change completed live chat using the user's Iran request and live source review of accessible public GovInfo documentation. Both returned HTTP 200/completed with three grounded descriptors, no client errors and no mission/runtime POSTs. These successful AI calls were not repeated after restart. The Times of Israel refusal remains an external access limitation: paste readable article text, upload a readable copy, or retain the link for later review.

Production publication remains separately blocked by the previously documented managed uploader limit. Saving or testing this repair does not establish production deployment or outgoing GitHub delivery.

## Why an exact owner decision is required

`docs/governance/intake-context-lock.md` states: “Explicit written approval must cover the exact change.” Its current rule 9 limits advisory failure learning to reserved owner plan discussions and explicitly excludes other cognitive phases. This proposal adds a narrowly bounded intake exception. `docs/governance/intake-ingestion-lock.md` also requires Quintin's approval for exact policy, code, hash and wiring changes. These are repository governance requirements, not a missing deployment authorization.
