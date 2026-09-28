# Live Apollo 11 simulation — 25 September 2026

**Continuation update, 26 September:** The owner accepted this exact proposal at `2026-09-25T22:16:38.118Z`. Endpoint recovery resumed the same run and generated three new specialist definitions. It now awaits journal-capacity repair and reconciliation of the already-successful a7 definition; collection has not started. See [the continuation report](2026-09-26-ingestion-controls-and-recovery.md) and [recovery receipt](2026-09-26-accepted-simulation-recovery-receipt.json). The observations below preserve the original pre-acceptance verification. On 2026-09-27 the receipt's conductor protocol tag was renamed to `tracegrid-conductor-v1` when the external mission receiver was removed; the recorded runs used the earlier tag.

The initial live Preview completed source intake, request qualification, Planning Agent preparation, a saved planner draft, and Conductor review. At that verification the mission was **planning / waiting for owner acceptance** on Collection. Collection, evidence validation, independent QA, and final report accuracy have **not** yet been verified live.

## Saved mission and next action

- Name: **SIMULATION — Apollo 11 source verification — 2026-09-25**.
- Run: `conductor_3686aad9-3253-4820-9a91-91f8a8364172`.
- Submission request: `81f32ac1-3bf7-4def-8b9a-fd5eb7786d83`.
- Current proposal: version **1**, digest `1b0c8ca1ca75368c0d2a61bac4c49ac85d09ef3fd9994610e728b420eecf89e3`.
- The owner accepted this proposal in Collection at `2026-09-25T22:16:38.118Z`. Preserve that acceptance; do not create another simulation or replay planning. The current next step is saved-checkpoint reconciliation after journal-capacity repair.
- The proposed collector is **Entity Research Agent (a7)** using Search1API's **Read a web page**. Its registered effect is `unknown`, so later calls still require exact-task approval with the actual URL arguments. Artifact Extraction (a8) is proposed for subsequent source work; validation and QA remain mandatory.

The user requested a live simulation. The prior requirement for explicit human acceptance of the current plan remains in force. No acceptance or task approval was fabricated for this test.

## Bounded benchmark

Only these NASA pages are in scope:

1. https://www.nasa.gov/history/apollo-11-mission-overview/
2. https://www.nasa.gov/mission/apollo-11/

The request limits public-page reads to six, excludes unrelated searches and account/monitor changes, and asks the collector to account for the initial intake retrieval within that budget. Selected source category: U.S. government releases. Selected outputs: evidence, temporal integrity, and Executive Brief export. Historical event dates are explicitly not publication-date filters.

The expected factual checks are launch on **16 July 1969**, lunar touchdown on **20 July 1969**, Earth return on **24 July 1969**, Armstrong as commander, Aldrin as lunar module pilot, Collins as command module pilot, and the distinction between the two astronauts on the surface and Collins in lunar orbit. The overview's separate “Landing” field describes Earth return. Both pages belong to NASA and do not provide independent institutional corroboration. These are benchmark expectations; the app has not yet produced a QA-approved result verifying them.

## Live evidence

| Stage | Observed result |
| --- | --- |
| Public-source intake | HTTP 200; 11,525 readable characters; actual NASA URL and title retained; `public-page`; no browser-provider attempt. |
| Source review | Completed under source contract v6. Five descriptors had quoted passages present in the retrieved text. Unsupported date and time-zone suggestions remained null. |
| Human-directed request | Qualification completed with four grounded descriptors and the explicit test objective. The chosen name, Government focus, selected category, outputs and blank date boundaries persisted. |
| Planner definition | AxiomForge generated and applied one a2 definition. |
| Planner draft | One successful a2 planning generation saved the bounded two-page task. |
| Conductor review | One successful a1 generation under planning contract v6 adopted the saved draft and created review version 1. |
| Acceptance boundary | Only a1/a2 prepared; zero collector tasks, assignments, mission provider invocations, collected evidence or acceptance records. |
| Rendered state | Collection, Agents, Reports and the exact mission route returned 200. The mission name and every proposed task matched saved data. All 12 agents rendered. The Information Conduit Map remained. |
| Mobile | Viewport and document width both 390 pixels; no horizontal overflow. |
| Reports | Saved mission list showed this run as planning; the workspace correctly showed “No workspace report generated.” |

The two a2 receipts remained unchanged after recovery: specification `49e5f053-81d9-4026-86b3-9d2d9e171488` and planner draft `b25fd4ed-c94e-4e70-a617-54195e86dd57`. The new a1 review receipt is `4677721b-6b77-4964-a522-fe6d7f19a6f4`, completed at `2026-09-25T20:53:11.548Z`. Applying a1's existing locked foundation was a separate recorded step, not a new generated Conductor definition.

The initial source request `d3a30266-9275-49f4-952e-945e142d4e43` was retrieved once. Its retained text was restored after repair; no second source retrieval was dispatched. Successful source review: `e4f6545c-ed68-4416-bde1-181919ed63d7`. Successful request qualification: `25c2a1fe-3dbb-4aed-8781-b06890a63944`.

## Defects found and repaired

1. **Source-review failure revisions were incomplete.** A historical v3 failure involving dates, time zone and response shape was absent from later revision declarations. Source v6 now derives the generation contract from the validator schemas, withholds malformed optional date/zone candidates, retains strict required-content/root validation, and acknowledges only the two reviewed historical failures. Historical operation IDs and uncertain outcomes remain protected.
2. **Planning had model/runtime contract drift and opaque failures.** The generated plan schema now carries the runtime's task, source-array and field bounds; execution metadata stays out of proposals. API failures preserve safe categories/status codes, and invalid planning outputs preserve allowlisted schema paths. No model retries were added. The historical v5 failure's exact cause was not recorded; this repair does not claim to reconstruct it.
3. **A learning gate could discard completed planner work during recovery.** The simulation stopped before a1 generation. Recovery now requires matching successful a2 definition/draft receipts, the unchanged saved draft, no a1 planning dispatch, no collection/grants, and a settled learning-gate blocker. Resuming retained the existing a2 artifacts and called only the previously undispatched Conductor stage.
4. **Known AxiomForge readiness failures were not uniformly recognized.** A new specialist definition may acknowledge the recorded unavailable-API condition only after current nonbillable readiness succeeds. Unknown failures and unavailable endpoints still block. This branch was checked with controlled workflows; a6 has not yet generated a live definition for this mission.
5. **Mission names were inconsistent or omitted.** Native mission creation now preserves the entered name. Registry projections use the saved specification name without rewriting historical rows, and Collection explicitly displays the mission being reviewed.

## Restart recovery

At `2026-09-25T21:18:38.509Z`, the restored Preview was checked against the saved mission. The restart had retained the repair files but omitted the installed `zod-to-json-schema` dependency; this caused mission reads to return HTTP 500. Reinstalling declared dependencies restored all **103 passing tests**. A platform-managed Preview refresh cleared the cached missing-module error.

The live read then confirmed the same active mission, version 1 and digest, all four original successful cognitive receipts, zero collector tasks/assignments/invocations, and no acceptance. Collection displayed the correct mission name with no browser errors. No source retrieval, generation, mission submission, acceptance or provider operation was replayed. The next action remains explicit owner acceptance in Collection.

## Verification and limits

**103 targeted tests passed** across source contract, intake, ownership, planning contract, recovery and plan-review suites. They cover actual request/response shapes with controlled model responses, unchanged history, narrow failure acknowledgement, exact-owner/version acceptance, later exact-task approval, and rejection of premature collection. Reproduce these controlled checks with `pnpm test:mission-review`; that command does not launch a live mission.

Scoped ESLint and `git diff --check` passed. Final TypeScript checking still reports the four existing platform diagnostics in the Google/Teable callback routes, `lib/auth.ts`, and locked `lib/credentials.ts`; no clean full-typecheck or production-build result is claimed.

One earlier browser check received 503 responses from workspace/registry reads. A fresh workspace read and subsequent full screen checks succeeded. The cause was not established, so this is recorded as an observed transient read failure, not a proven reliability repair. The final browser pass recorded no page errors, failed reads or operational write attempts, and the proposal digest/acceptance state remained unchanged.

No publication, automation activation, monitor change, historical mission replay, or new mission submission followed the saved simulation. Final collection coverage, source-citation accuracy in the delivered report, independent QA acceptance, and successful mission completion remain pending the required owner acceptance and subsequent live execution. The sanitized [receipt](2026-09-25-live-simulation-receipt.json) records the current boundary.
