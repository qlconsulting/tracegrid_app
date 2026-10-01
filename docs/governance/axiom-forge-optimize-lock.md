# Axiom Forge optimize lock (hard, owner approval only)

The Axiom Forge optimize formula is hard-governing logic. **Only repository owner Quintin can approve a change to it.** In this repository the owner is the `AUTHORIZED_EMAIL` account in `lib/tracegrid/access-policy.ts` (`quintin@tracegrid.ai`) and the GitHub account `@qlconsulting`. A Cursor agent, a Teable AI edit, a Teable automation or routine, a Teable table row, another administrator, or a pull request reviewer cannot approve, make, or route around a change without Quintin's written approval for that exact change.

## Governed files

| Path | Purpose |
| --- | --- |
| `lib/tracegrid/intake/mission-optimize.ts` | The formula, its runtime fingerprint, and the server rebuild. |
| `tests/tracegrid-mission-optimize.test.ts` | Unit proof of the guarantees below. |
| `tests/tracegrid-mission-optimize-million.test.ts` | One-million-mission proof and paired performance model. |
| `tests/tracegrid-mission-optimize-ab.test.ts` | A/B stress test: varied intake, and foreign-centric localized missions with no U.S. entities. |
| `docs/governance/axiom-forge-optimize-lock.md` | This document and its approval ledger. |
| `.cursor/rules/owner-governance-locks.mdc` | Cursor rule that applies every owner lock to every Cursor agent. |
| `.github/CODEOWNERS` | Names the owner as the required reviewer for locked paths. |
| `.github/workflows/governance-locks.yml` | Runs every owner-approval lock test in CI. |

`tests/tracegrid-axiom-optimize-lock.test.ts` enforces the SHA-256 of every governed file, checks this ledger, verifies the runtime fingerprint, and checks the wiring below. Any edit, including whitespace, fails that test.

## What the formula guarantees

- The mission text, the supporting context, and every other field stay exactly as the user wrote them. The optimization lives only in `intake.optimization`: the formula version, the endstate, and the brief.
- The brief never enters the request text, the intake receipt fingerprint, the three of five gate, the conductor input, or the evidence anchor. Evidence is judged exactly as it would be without the optimization.
- A request that cannot start a run is not optimized.
- The endstate comes from the Mission Conductor's grounded objective when one exists, otherwise from the user's own words, and it carries the user's Why cue.
- Each in-scope collector is curated with the public sources its contract lists and the first connected MCP tool its catalog entry lists. Public page collection uses rtrvr MCP first and Notte MCP only after rtrvr fails, or when the page needs a proxy or is hard to navigate. A named backup runs only after a failure, and a failed tool is not repeated.
- When a lane still loses a source after its retry, the Mission Conductor may re-task that source to another in-scope lane whose contract lists it.
- A selected scope stays selected and a full scope stays full. Private channels are never listed, assigned, or scored.
- GRIDICON applies to validated public quotations and stays off when no public source is in scope.
- The fourteen-step agentic loop is written out with mission bindings at the task boundary, tool selection, evaluation against the endstate, the gap check for missing cues, and the AxiomForge self-check.
- Supporting context that does not share the mission subject stays attached as a reference and does not set scope, expertise, or search terms. Context in a script or language that the subject check cannot compare word for word is left for the Mission Conductor to confirm.
- A mission that names a foreign locality, in English or in the country's own language, or is written in another language carries that locality and those languages. Localities are listed in the order the mission names them. A request that mixes languages keeps each one, and a named locality turns a script label into its language. Agents search and quote in those languages alongside English and keep each quotation in its original language for GRIDICON. Local context is recommended when foreign sources are in scope. In a full scope, a foreign-centric mission lists foreign categories first and U.S. categories last, and U.S. categories serve it only when they report on that locality. A mission that names the United States keeps its standard order. Ambiguous names such as Jordan and Georgia, and homographs such as المغرب, 中国地方 and the Indian Ocean, are not read as countries.
- Sentence breaks and end punctuation follow the request's own script, a translated output language is stated, and no character is ever split.
- A brief is never cut mid-sentence. When its required lines would pass 4,000 characters, the brief carries a compact copy of the endstate and the mission subject, and Start with becomes optional. The endstate field keeps the full endstate. If the required lines still cannot fit, nothing is optimized.
- The formula reads no Teable table, so a Teable row cannot change what it writes.
- When a run or plan starts, the server rebuilds the brief from the current mission and the connected tools. A brief supplied by the browser is discarded.

## Enforcement layers

1. **Hash lock.** `tests/tracegrid-axiom-optimize-lock.test.ts` fails on any change to a governed file. Run it with `npm run test:axiom-optimize-lock`.
2. **Runtime fingerprint.** `optimizeMission` and the server rebuild run the formula on fixed fixtures and compare the result with `OPTIMIZATION_FINGERPRINT`. A mismatch stops the optimization in the browser and on the server with an integrity error. Runs without an optimization are unaffected.
3. **Server rebuild.** Run start (`lib/tracegrid/conductor/local-handler.ts`) and plan-only generation (`lib/tracegrid/intelligence-execution.ts`) rebuild the brief with the locked formula before any agent sees it.
4. **Cursor.** `.cursor/rules/owner-governance-locks.mdc` is always applied to Cursor agents in this repository.
5. **Teable.** `teable.md` and `axiom-forge/teable.md` carry the owner-locked notice that Teable's app builder reads. Teable automations and routines have no approval to edit a governed file.
6. **GitHub.** `.github/CODEOWNERS` names `@qlconsulting` for every locked path. With "Require review from Code Owners" enabled on the default branch, only the owner can approve a pull request that touches one.
7. **CI.** `.github/workflows/governance-locks.yml` runs every owner-approval lock test and the optimize unit proof on each pull request and each push to `main`, including commits Teable publishes. A failing check marks the change as unapproved. The million-run proof runs on demand with `npm run test:mission-optimize-million`, and the A/B stress test with `npm run test:mission-optimize-ab`.

The lock test also checks this wiring. Removing any of it is a lock violation:

- The intake page stages refinement for explicit owner acceptance before adding the separate brief with `optimizeMission`; it removes the brief with `clearOptimization`. The staged AxiomForge master prompt is not the formula's execution brief. Changes after acceptance invalidate that acceptance.
- Run start calls `refreshOptimization` before `localMissionInput`, and plan-only generation calls `refreshOptimization`.
- Agent prompts include `optimizationDirective`, and Axiom Forge curation receives `axiomForgeOptimization`.
- The intake schema keeps the strict `optimization` shape.
- The request text, mission anchor, coherence gate, conductor input, and evidence verification never read the optimization.

## Prohibited without Quintin's written approval

- Editing, reformatting, renaming, or deleting a governed file, or changing a hash, the runtime fingerprint, or this ledger.
- Writing the brief into the mission description or into any text the intake gates or the evidence anchor read.
- Letting the browser, a Teable row, or any stored text supply the brief the agents receive.
- Naming a tool that is not a connected MCP tool listed for that agent, or listing, assigning, or scoring a private channel.
- Widening a selected scope or narrowing a full scope.
- Removing a wiring call listed above, or weakening a threshold in any proof test.

## How Quintin approves a change

1. Quintin states the exact change in writing in his own request.
2. The same commit updates the governed files, updates `OPTIMIZATION_FINGERPRINT` when the formula output changes, updates every SHA-256 in `tests/tracegrid-axiom-optimize-lock.test.ts`, and adds a ledger entry below that quotes the approval with its date and the new formula hash.
3. The lock test and every proof test pass. Approvals are commit-scoped. An earlier approval does not cover a later change.

## Approval ledger

- 2026-10-01. Quintin: "Also, fix all 7 of the changes you listed previosuly to potentialy fix this and otehr issues. You have my approval to do what is necessary." For this lock, `.github/CODEOWNERS` adds owner review for the intake background runner, its worker, the intake configuration, history retention and their test, and `.github/workflows/governance-locks.yml` runs `tests/tracegrid-intake-background.test.ts` with the other intake locks. The Axiom Forge optimize formula, its tests and its stored hashes are unchanged; the intake behavior is recorded in `docs/governance/intake-ingestion-lock.md` and `docs/governance/intake-context-lock.md`.

- 2026-09-30. Quintin: "We also should adjust the loop to ensure learning is exercised post misssion", together with "Now, refine the code to make all learning take place post mission completion to further speed up the process and remove inhibitors to mission execution. Each mission run will end with learning for all agents." and "Ensure any governing logic surrounding this is edited to reflect also". Step 3 of the agentic loop is now Review mission feedback and step 14 is now Queue post-mission learning and remain available; `OPTIMIZATION_LOOP` mirrors both, so every brief writes out the renamed steps. Formula `axiom-forge-optimize/5`, runtime fingerprint `a922c65dc360b19d856422b83c4caa79c73c817297086ce0f8435be76abf680e`. Optimizer source SHA-256 `b28214fffd8c6d754c5370e237e4616e7312bea27f8783dc344b78a01d2fc742`. No other part of the formula changed, and its dedicated tests are unchanged.

- 2026-09-30. Quintin: "I want to ammend the current mandated and structured Mission Conductor rule to maintain the current default" and add the per-mission manual Axiom Forge choice, exact specialist inheritance, immutable acceptance/restart and agent output panels. `docs/governance/mission-specification-lock.md` records the scoped amendment. This covers the new specification tests in shared CI, their CODEOWNERS, the shared Cursor rule and integration-guide references, and matching shared-file/ledger hashes. Formula `axiom-forge-optimize/2`, its runtime fingerprint, dedicated proofs and source SHA-256 `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4` remain unchanged.

- 2026-09-30. Quintin requested concise conceptual plans, independent continuation after plan acceptance, initial activation of all mission-selected collectors/monitors/entity-discovery agents, overlapping downstream preparation, status-only refresh and questions during execution (request paraphrased). The complete scope is recorded in `docs/governance/mission-specification-lock.md`. This covers the new worker/conversation paths in shared CODEOWNERS, the shared Cursor rule, CI continuity checks and worker build, matching shared-file hashes and this ledger. Formula `axiom-forge-optimize/2`, its runtime fingerprint, dedicated proofs and source SHA-256 `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4` remain unchanged.

- 2026-09-30. Quintin: "Approve complete repair (Recommended)" for `docs/proposals/2026-09-30-intake-chat-repair.md`, including its matching governance updates. This covers adding the intake-recovery regressions to shared CI, extending CODEOWNERS to the new intake/accounting helpers and tests, and updating this ledger and the corresponding shared-file checksums. The reviewed remaining repair patch SHA-256 was `f31a881f1e83396cd23bf1bbf1da933f6ba2a8a54ebdbab2c8da3e67291e4e73`. Optimizer source SHA-256 `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4`, formula, runtime fingerprint and dedicated proof tests remain unchanged.

- 2026-09-29. Quintin: "Determine the issue and fix it so that user can actually run missions" and repair source analysis, dynamic intake and chat. `docs/proposals/2026-09-29-intake-reliability.md` records the concrete scope. This ledger entry covers shared CODEOWNERS/CI additions and matching hashes for the intake repair only. The optimizer formula, runtime fingerprint and its dedicated tests remain unchanged.

- 2026-09-29. Quintin requested TubeOnAI and Press Ranger media capabilities and administrator-only account/credit/usage/billing tools across MCP providers (request paraphrased). This authorizes adding the corresponding media/access regression suite to shared CI and updating this document/workflow hash. The command-rule restriction is recorded in `docs/governance/command-tool-authority-lock.md`. Optimizer source, formula, runtime fingerprint and proof tests remain unchanged; no optimizer behavior or publication change is authorized.

- 2026-09-29. Quintin requested adding the supplied providers and treating FUSE API functions as potential mission tools alongside MCP tools (request paraphrased). This covers adding the provider integration regression suite to shared CI and updating this document/workflow hash. The optimizer source, formula version, runtime fingerprint and proofs remain unchanged. The provider extension is recorded in `docs/governance/command-tool-authority-lock.md`; it does not replace the optimizer's existing brief or its source boundaries.

- 2026-09-29. Quintin: "Approve all fixes (Recommended)" for the scoped intake follow-up in `docs/proposals/2026-09-29-intake-recovery-follow-up.md`. This authorizes adding the quoted-question helper to shared CODEOWNERS and its regression suite to CI, with matching shared-file hashes and ledgers. The previously approved owner notice in `teable.md` was narrowly restored after a demonstrated managed-baseline regression. Formula `axiom-forge-optimize/2`, runtime fingerprint, both proof files and formula source SHA-256 `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b` remain unchanged. This entry grants no formula, task-authority or publication change.

- 2026-09-28. Quintin: "Approve both (Recommended)" for the concrete qualified-launch and post-approval broad-learning proposal. The retained approval is recorded in `docs/proposals/2026-09-28-qualified-mission-launch.md`; subsequent requests cover progressive conversational intake and removing generated field labels. This permits adding the readiness/receipt and learning-boundary paths to shared CODEOWNERS and the qualified-launch regression to CI, with corresponding shared-file fingerprints. Formula `axiom-forge-optimize/2`, its runtime fingerprint and both formula proof files remain unchanged. Formula source SHA-256 remains `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`. This entry grants no formula change, new tool authority or publication permission.

- 2026-09-27. Quintin: "Lastly, when selecting Axiom Forge Optimize the system should not just run the optimization in the background, it should dynamically optimize the users current intake content and prompt the user to accept the changes before they are locked for execution." This approves the separate intake refinement/acceptance workflow and corresponding wiring assertion. Formula `axiom-forge-optimize/2` remains unchanged; `lib/tracegrid/intake/mission-optimize.ts` SHA-256 remains `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`, and its runtime fingerprint is unchanged. The formula's brief remains outside all evidence and grounding. Acceptance is owner-bound and input-bound; edits require review again.

- 2026-09-27. Quintin: "Now, lock this a very hard locked governance that ONLY I can approve changes for in both cursor and teable and tehn run 1 million simulations again with more complexity to prove the formulaic logic and code." Formula `axiom-forge-optimize/2`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`.
- 2026-09-27. Quintin: "Run these test one trillion times each to sruface any weaknesses in the formula to be corrected to strengthen its integritiy, conistency, optimization, and accuracy." The A/B stress test surfaced six localization weaknesses in formula v2, corrected in this change. The A/B stress test and its decision sweep are added in this change to carry out the request. Formula `axiom-forge-optimize/3`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `dc210a04f9aea5a667ca24799b507dc37fd7227bd881d9cd5b9693fb68a6140e`.
- 2026-09-27. Quintin: "Run these test one trillion times each to sruface any weaknesses in the formula to be corrected to strengthen its integritiy, conistency, optimization, and accuracy." Stress probes of formula v3 surfaced five more weaknesses, corrected in this change: a brief whose required lines passed the limit was cut mid-sentence and lost its loop bindings; localities were capped in table order instead of the order the mission names them; country names written in the country's own language were not read; a script label was repeated beside the language a named locality confirms; and a request that mixes Arabic and Persian, Japanese and Chinese, or Russian and Ukrainian lost one language. Formula `axiom-forge-optimize/4`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4`.

- 2026-09-29. Quintin requested repair of contextual five-W indicators and repeated mission submission errors (request paraphrased; scoped in the intake gate and ingestion ledgers). This entry covers adding submission/API-response regressions to the shared CI workflow and its corresponding ledger/hash updates. Formula `axiom-forge-optimize/2`, runtime fingerprint, both formula proof files and formula source SHA-256 `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b` remain unchanged. Server submission still rebuilds the approved brief before creating a new run. Looking up an already-saved run does not rebuild or execute it. No formula or tool-authority change is authorized.

- 2026-09-29. Preservation audit: Quintin's owner-directed plan-review request is recorded in `docs/governance/intake-context-lock.md`; its implementation in `14d2cff` added the plan-review CI command without updating the shared workflow checksum here. His current request to integrate compatible GitHub changes while preserving dashboard, intake and mission execution (paraphrased) is verified with additional dashboard, session and provider regressions in the same workflow. This update records the actual shared CI and ledger hashes. Formula `axiom-forge-optimize/2`, runtime fingerprint, both formula proof files and formula source SHA-256 `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b` remain unchanged. This is a consistency repair and preservation check, not approval for a formula change or broader execution authority.

- 2026-09-28. Quintin's current request (paraphrased) explicitly authorizes hard governance for complete relevant intake, inactive new selections, and credit-backed contextual chats. This approves adding `docs/governance/intake-context-lock.md` and its sources/tests to the shared Cursor rules, CODEOWNERS, and CI, while retaining the mission-tool-containment and split-ops locks. It also approves the necessary input-clearing and substantive-answer changes recorded in the intake-gate ledger. The optimization formula, runtime fingerprint, unit proof and million-case proof are unchanged. Formula source SHA-256 remains `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`. This is not permission for future unrelated changes or publication.

- 2026-09-28. Quintin authorized repairing failed source ingestion and dynamic intake downfill and restricting changes to administrators (request paraphrased), then explicitly requested: "Can you ensure teable and it's native scraper are used for the intake process using teable AI credits? MCPs should not be needed until a mission is executed." This approves the native intake/recovery lock and its shared Cursor-rule, CODEOWNERS and CI wiring. The existing stricter owner-only approval rule stays in force. Formula `axiom-forge-optimize/2`, runtime fingerprint, unit proof and million-case proof are unchanged; formula source SHA-256 remains `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`. Mission execution still rebuilds its tool-aware brief. This entry does not approve a formula change or replay of uncertain operations.
