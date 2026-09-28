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

- 2026-09-27. Quintin: "Lastly, when selecting Axiom Forge Optimize the system should not just run the optimization in the background, it should dynamically optimize the users current intake content and prompt the user to accept the changes before they are locked for execution." This approves the separate intake refinement/acceptance workflow and corresponding wiring assertion. Formula `axiom-forge-optimize/2` remains unchanged; `lib/tracegrid/intake/mission-optimize.ts` SHA-256 remains `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`, and its runtime fingerprint is unchanged. The formula's brief remains outside all evidence and grounding. Acceptance is owner-bound and input-bound; edits require review again.

- 2026-09-27. Quintin: "Now, lock this a very hard locked governance that ONLY I can approve changes for in both cursor and teable and tehn run 1 million simulations again with more complexity to prove the formulaic logic and code." Formula `axiom-forge-optimize/2`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `6f1058e927daa46efa53752e94e467798ab35d37b89bd4ca9e835d7a9a73593b`.
- 2026-09-27. Quintin: "Run these test one trillion times each to sruface any weaknesses in the formula to be corrected to strengthen its integritiy, conistency, optimization, and accuracy." The A/B stress test surfaced six localization weaknesses in formula v2, corrected in this change. The A/B stress test and its decision sweep are added in this change to carry out the request. Formula `axiom-forge-optimize/3`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `dc210a04f9aea5a667ca24799b507dc37fd7227bd881d9cd5b9693fb68a6140e`.
- 2026-09-27. Quintin: "Run these test one trillion times each to sruface any weaknesses in the formula to be corrected to strengthen its integritiy, conistency, optimization, and accuracy." Stress probes of formula v3 surfaced five more weaknesses, corrected in this change: a brief whose required lines passed the limit was cut mid-sentence and lost its loop bindings; localities were capped in table order instead of the order the mission names them; country names written in the country's own language were not read; a script label was repeated beside the language a named locality confirms; and a request that mixes Arabic and Persian, Japanese and Chinese, or Russian and Ukrainian lost one language. Formula `axiom-forge-optimize/4`. `lib/tracegrid/intake/mission-optimize.ts` SHA-256 `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4`.
