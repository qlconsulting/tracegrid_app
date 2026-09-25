# Cursor sync reconciliation and review — 2026-09-25

The Cursor changes available through the platform-managed GitHub link have been reconciled in TraceGrid. The Preview loads, all 12 agents render, and the previously merged QA packaging / Conductor review flow is restored. This verifies the integration of the available code; the execution defects below still prevent an unrestricted mission-readiness claim.

## Revisions and synchronization boundary

- Starting checkout: `a15f6e0c3398187f20acc405f07d3dbe9f8182fe` (`sync workspace baseline`), initially clean.
- Already-merged Cursor PR #35: `3ae87427538091cc5a9b8c658f2993257be32212` (`Merge pull request #35 from qlconsulting/cursor/qa-conductor-package-0bd0`).
- Following synchronized snapshot: `bd2ec0fc8ed1844d16c77cd6464a1e754d5c9661` (`4c04a8f Record the latest Cursor review and execution blockers`). Its tree added the prior review report but removed the eight-file PR #35 implementation. The starting checkout retained that removal.
- Reconciliation reapplied the exact `a2b7297..3ae8742` QA delta with a three-way application onto `a15f6e0`. Every file applied cleanly. Newer geographic-planning and provider-access changes were retained.
- Corrected the unescaped apostrophe in the new `payload.countrySites` planner instruction in `conductor/clients.ts`. It caused parser errors and HTTP 500 responses in the Preview. A supported platform Preview restart cleared the stale compilation error after the source correction.
- The app's existing GitHub link handles outbound synchronization of the resulting commit. No manual remote, clone, push, external comment, merge, credential change, or production publish was performed.
- Fresh remote-main, open-PR, and GitHub check statuses were not exposed by the available linked-app CLI/API. The statements above concern immutable commit objects received through app synchronization; they do not assert that no newer remote commit exists.

## Integrated behavior

The restored code assigns consolidation and packaging to QA/QC (`a11`), reviews the collected sources through QA, and hands the package to the Mission Conductor (`a1`) for the new `report` phase. It restores `qa-handoff.ts`, the report output schema/instructions, analysis-report retention in interactive workflow state, and the original QA handoff test.

Incoming provider access remains present: Validation (`a6`) inherits Collector (`a3`) access, with administrator overrides. The provider catalog additions, MiroMiro/ViralSky REST contracts, combatant-command planning context, and both foundation versions remain as synchronized. Foundation v1 remains active; v2 is retained and both packages pass integrity verification. No UI files, agent records, saved mission records, credential bindings, or approved foundation text were changed by this reconciliation.

## Unresolved findings

### P1 — Provider-scope revocation is not enforced when an existing task executes

`runtime/durable-store.ts:214` saves `toolAccess`, and `conductor/store.ts:50` uses it for planning eligibility. However, `runtime/durable-store.ts:40–43` builds the dispatch context from existing per-tool grants without rejecting a provider-scope denial; `runtime/engine.ts:27` consequently accepts the still-enabled grant. The source-reader selection also prefers an existing grant without checking that override.

A local durable-store probe gave `a6` a valid rtrvr task/grant, saved `{scope:'rtrvr-mcp',agentId:'a6',enabled:false}`, verified `agentMayUse(...) === false`, and executed the already-created task with a controlled adapter. Result: `status:'succeeded'`, one controlled dispatch. No external provider was called.

Provider-scope denials must participate in task loading, automatic grant creation, source-reader selection, and the final pre-dispatch check, including already-saved tasks.

### P1 — Analysis and extraction still have no model output schema

Restoring PR #35 restores the `analyze` instruction, but `conductor/clients.ts:23` still has no `phaseContracts.analyze`. The actual model request for `generate('analyze',...)` omits `tools[0].input_schema`. An intercepted local transport observed the missing schema and returned a controlled HTTP 400. This is not a live model response.

The six workflow replays replace `ConductorClients.generate`; therefore their successful analysis/extraction cases do not test this real model contract.

### P1 — Per-item validation still requires whole-mission coverage

Both execution paths call `verifyCollectedEvidence()` on individual records. That helper also requires every selected source category. A valid pair of `us-media` and `us-government` records passes together, but either record alone fails with `Collected evidence does not cover every explicitly selected source category.` Individual provenance/relevance checks and aggregate category coverage must be separate.

### P1 — Interactive consolidation restores the unfiltered evidence set

`conductor/interactive.ts:287–290` filters the collection and validation findings. On the next command, `:311` verifies the original collection with those filtered findings. A two-record collection with one accepted finding fails with `Validation must review each actual evidence record exactly once.` Persist accepted IDs and use the same set for consolidation and QA while retaining the original collection as history.

### P2 — Previously reviewed identity, routing, and handoff issues remain

The controlled reproductions from the [previous review](2026-09-25-cursor-synchronized-review.md) still establish:

- Two records without a top-level URL are treated as duplicates; the second is rejected despite an unknown source identity.
- The validation model schema omits the local `assessment` contract, while failed scope/relevance results throw before scope-correction routing.
- `/article?id=1` and `/article?id=2` collapse to the same identity and cause `search-again`; path case is also folded.
- Once the first collector claims 32 sources, a later collector can have a waiting source and no replica capable of draining it.

Specialist handoff is partially improved by PR #35: interactive analysis reports are saved and passed to Conductor reporting, and the signed path includes them in consolidation. Extraction return values are still discarded in both paths (`interactive.ts:301`, `service.ts:247`); interactive consolidation also omits the retained reports from its payload. Treat the prior specialist-handoff finding as partially addressed, not closed.

### P2 — Geographic planning still depends on the advertising-monitor catalog

`combatant-command-sites.ts:69–71` builds country ownership from `COMBATANT_MEDIA` and adds only Iran back. The approved advertising substitutions removed Russia, Cuba, and North Korea. All three now return empty country/command matches, despite being valid mission geographies. The explicit Iran correction passes its tests but does not resolve this dependency. Geographic ownership should use a separate complete mapping.

### P2 — A place name alone triggers unrelated preplanning reads

Both execution paths unconditionally call `readPlanningContext` before planning. A controlled reader for `Calculate payroll tax in Canada.` was called for NORTHCOM's homepage, NORTHCOM press releases, and Canada's official homepage. There is no mission-purpose or selected-source gate, and every plan receives a United States frame. These are planning-context reads, not verified mission evidence; they still need a relevance/scope boundary and an explicit overall time budget.

## Verification and limits

- **84 tests passed** across QA handoff, tool access, workflow replay, conductor, source retrieval, intake suggestions, and Preview authentication. The conductor suite includes foundation protection checks.
- Workflow replay explicitly used **`WORKFLOW_RUNS=6`**, covering two cycles of the three fixture mission types: six completed, four analyzed, two extracted, two packaged deliverables, six Conductor reviews. The upstream test's static title says “one thousand”; this run did not execute 1,000 missions.
- **53 additional tests passed** across combatant-command sites, relevant saved media context, provider contracts, direct-provider routing, and public-source extraction. Total: **137 passing tests**.
- Local adverse-input / intercepted-model probes confirmed the unresolved findings above. No live AI generation, provider collection, operational mission, or scheduled maintenance was run.
- Scoped ESLint and `git diff --check` passed.
- Full TypeScript check remains unsuccessful with **32 diagnostics** after reconciliation, including existing auth issues and conductor/handoff typing issues. The parser failure is corrected; this is not a clean build claim.
- Actual Chromium verification through the existing developer login: `/api/runtime?view=registry` returned **HTTP 200**, readiness reported true, all **12 agent headings** rendered, and there were **zero page errors**. Readiness here is registry readiness, not proof of successful mission execution.
- The public-source tests preserve direct GET extraction, DNS/redirect restrictions, terminal size/type errors, and governed recovery. Source-history compatibility, grounded intake ownership, and development-only Preview authentication tests passed.
- Provider catalog/contract tests do not establish credential availability or deployment of new routes to the separate Netlify worker. That worker was not deployed here.
- No production build, large replay/crawler suite, monitor reallocation, scheduled-job replay, live mission, or publication was performed.

Verification logs and probes in this session: `/tmp/cursor-sync-focused-tests.log`, `/tmp/cursor-sync-provider-tests.log`, `/tmp/cursor-sync-types.log`, `/tmp/cursor-sync-lint.log`, `/tmp/cursor-sync-browser.json`, `/tmp/cursor-sync-reproductions.json`, and `/tmp/cursor-sync-additional-probes.json`.
