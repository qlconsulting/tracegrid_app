# Cursor synchronized update review — 2026-09-25, 15:35 UTC

Reviewed Cursor commit [`128e1e4a898b9317229ce4bfe4aed3e288abf766`](https://github.com/qlconsulting/tracegrid_app/commit/128e1e4a898b9317229ce4bfe4aed3e288abf766), “Merge conductor tailoring so extraction uses the original source.” Its author is Cursor Agent and its recorded timestamp is 2026-09-25 15:13:13 UTC. The reviewed app checkout was `a2b7297e2459387e8fe08af20a5d99bd300df0cb`, which adds the separately completed agent-list repair.

The comparison against the completed intake update `c297991` contains 34 changed files. Cursor's synchronized code changes planner/conductor responsibilities, source-search replicas, retries, per-record validation, analytic/extraction routing, browser preference and duplicate handling. This is already synchronized application code, not a proposed merge performed by this review. The earlier `0092b9c` synchronization and Cursor `128e1e4` have the same file contents.

**Assessment: the new execution paths are not ready for reliable mission use.** Existing focused tests pass, but the reproductions below expose failures outside those fixtures.

## Scope and access limits

Used the app's platform-managed GitHub synchronization and immutable local commit objects. The available linked-app interface does not expose a fresh open-PR list or GitHub check statuses; neither is claimed verified here. The prior review's PR statuses must not be treated as current.

No GitHub connection was requested or used, and no GitHub comments, merges, pushes, deployment or operational mission were performed. Only this report is being added to application source. All new reproductions use local fixtures; the model-wire reproduction intercepts fetch and uses a controlled invalid-domain endpoint.

## Confirmed findings

### P1 — The new analysis/extraction phase lacks its actual model contract

Affected locations: [phase contracts](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/clients.ts#L23), [phase instructions](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/clients.ts#L71), and [interactive dispatch](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L297).

`Phase` now includes `analyze`, and both execution paths call it for a8/a9/a10/a12. `phaseContracts` and `instructions` still contain only plan, arguments, validate, consolidate and qa.

A controlled invocation of the actual `conductorClients.generate('analyze', ...)` produced a model request with **no `tools[0].input_schema`** and an **`undefined` instruction**. The intercepted model endpoint rejected it with HTTP 400. This is a reproduction of the outgoing contract defect, not a claim that a live provider was called. TypeScript also reports the missing `analyze` property at `clients.ts:71`.

Define and validate the analysis/extraction output contracts and instructions before calling this phase. The supplied helper and workflow tests do not exercise this real model contract.

### P1 — Per-record validation now requires every selected source category on each individual record

Affected locations: [interactive validation](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L262), [signed validation](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/service.ts#L217), and [aggregate coverage check](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/service.ts#L73).

The new replica loop passes one evidence item and its one finding to `verifyCollectedEvidence`, but that function checks coverage of **all** explicitly selected categories. Each finding has exactly one category. Consequently, a mission selecting two or more categories cannot pass even with complete combined evidence.

Reproduction: one `us-media` record plus one `us-government` record passed as a combined review. Passing the first record through the new per-item call threw `Collected evidence does not cover every explicitly selected source category.`

Separate item-level provenance/relevance checks from aggregate mission coverage. Perform the complete-category check after assembling the accepted findings.

### P1 — Interactive consolidation reintroduces evidence removed during validation

Affected locations: [accepted evidence filtering](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L282) and [consolidation](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L306).

Validation removes duplicate/out-of-scope IDs from `acceptedCollection` and `flow.validation.findings`. The following command loads the original `collection` and passes it to `verifyCollectedEvidence` alongside those filtered findings. Any removal makes their record counts inconsistent, stopping a previously accepted review before consolidation.

Reproduction: a one-record accepted review passes; the same review paired with the original two-record collection throws `Validation must review each actual evidence record exactly once.`

Persist the accepted IDs and use that same accepted set for consolidation and QA while preserving the original collection as audit history.

### P2 — Missing top-level URLs make unrelated collectors' evidence look like duplicate sources

Affected locations: [URL extraction](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L258) and [duplicate identification](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/validation-handoff.ts#L36). The signed service uses the same logic at line 212.

Only `data.url` supplies the identity used for duplicate filtering. Provider results with `sourceUrl`, `resolvedUrl`, nested records or text provenance instead become the empty string. `duplicateSources` treats that empty string as a shared source and rejects subsequent agents' records.

Reproduction: two otherwise different units from a3 and a7, both without a top-level URL, marked the second evidence ID as a duplicate. Missing identity is not proof of shared origin. Use validated finding provenance and leave an unresolved identity unresolved.

### P2 — Scope correction is not wired to the production validation contract

Affected locations: [model schema](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/clients.ts#L26), [early verification](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L262), and [scope return handling](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L266).

The local Zod schema accepts `assessment.scope`, and the scope-return helper requires it. The actual model tool schema excludes `assessment` and has `additionalProperties: false`. A conforming generated result cannot request the new scope-return path. Moreover, `verifyCollectedEvidence` throws on `passed:false`, nonempty issues or failed relevance before `scopeKickbacks` can run.

A controlled rejected scope review failed at the early verification step. The signed path additionally records a scope-return gap but does not dispatch the tighter re-read.

Make scope dispositions explicit in the wire schema, handle rework before requiring a passing result, and preserve the normal provenance/authorization requirements for any re-read.

### P2 — Source identities still discard meaningful page identifiers, now affecting retries

Affected location: [source identity](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/search-policy.ts#L26).

The identity helper removes the entire query and lowercases the full URL, including the path. It now drives both routed display deduplication and cross-agent search decisions.

Reproduction: `https://example.org/article?id=1` from a3 and `...?id=2` from a7, with different digests, both become `url:https://example.org/article`; `collectionSearchDecision` returns `search-again`. Distinct pages are incorrectly treated as already collected, potentially wasting calls and hiding source differences. This extends the source-identity problem documented in the earlier PR 34 review.

Preserve meaningful query parameters and case-sensitive path segments. Remove only known tracking parameters and reconcile different representations of the same actual source.

### P2 — The replica cap can strand a later collector's entire queue

Affected locations: [capacity calculation](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/source-handoff.ts#L69) and [same-agent retasking](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L228).

`room` subtracts all claimed/extraction sources across the mission, including other collectors and completed work. Retasking drains only the current agent's pending queue. Once an earlier collector has claimed 32 sources, a later collector receives no initial replica and therefore has no replica to drain its queue.

Reproduction: a3 queued 32 pages; a4 then found one new signal. The result was **0 new a4 replicas, 1 pending signal, and no a4 extraction task**. The subsequent workflow can advance without extracting that waiting signal.

Track actual active capacity by the intended collector/pool, and guarantee pending work is serviced before collection is considered finished.

### P2 — Specialist results are not handed to consolidation or independent QA

Affected locations: [specialist calls](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L297), [consolidation payload](https://github.com/qlconsulting/tracegrid_app/blob/128e1e4a898b9317229ce4bfe4aed3e288abf766/lib/tracegrid/conductor/interactive.ts#L307), and the matching signed-service lines 243–251.

Analytic outputs are held in a local `analysisReports` array used only for selecting extraction packets. Extraction return values are awaited and discarded from the mission result flow. Consolidation receives evidence, validation and collection gaps; QA receives the resulting report and validation. Neither gets an explicit specialist-result/artifact handoff.

Cognitive diagnostics may retain model outputs, but those diagnostics are not the consolidation or QA payload. After repairing the missing analysis contract, the requested specialist/artifact outputs still need a bounded, persisted, evidence-linked handoff into the final report and QA.

## Already resolved during the preceding request

The browser-order change in `128e1e4` made an older unsettled Notte-first retrieval fail when the runtime registry was read, hiding all 12 saved agents. The separate agent-list repair (`de20be0`, synchronized here as `a2b7297`) adds read-only compatibility and is present in this checkout. Its live verification established a successful registry response and all 12 agents rendered. This review does not reopen that completed fix or change the current rtrvr-first execution order.

## Verification and limits

- **69 focused offline tests passed:** conductor, routing, lifecycle, search policy, source handoff, validation handoff and wide-net tests.
- Additional controlled reproductions confirmed the missing analysis wire schema, per-record coverage failure, post-filter consolidation mismatch, empty-URL deduplication, unreachable rejected-scope handling, query-identity collision and stranded second-collector queue.
- Full TypeScript checking reports **33 diagnostics** on the reviewed checkout. This includes existing auth/credentials and earlier Conductor typing issues, plus new phase and handoff/type errors. It is not a clean type check; the new missing `analyze` instruction is independently confirmed.
- Did not rerun the million-iteration tailoring suite, the hundred-thousand-iteration handoff replay or the live-page crawler. Large synthetic replay counts do not establish actual model-contract compatibility or live mission completion.
- No live AI/provider collection, stored mission mutation, timer replay, build, publication or deployment was needed for this review.

Recommended order: complete the real analysis/validation contracts; correct individual versus aggregate evidence validation and preserve the accepted set; then repair source identities, replica accounting and specialist-result handoffs. Add workflow tests that use the actual client tool schemas, multiple source categories, nested/absent URLs, duplicate removal and more than one collector's pending queue.
