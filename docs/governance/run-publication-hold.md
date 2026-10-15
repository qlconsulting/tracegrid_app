# Run publication development hold

While the owner's hold is on, a run (intake, mission, source retrieval, post-mission learning, Information Domain Analysis learning, and the deferred queue drained by `/api/teable-budget`) writes nothing to Teable and creates no Teable table or field. Held items are dropped, not kept for later, so an interrupted development run never reaches the Teable contextual intelligence layer.

The switch is `RUN_PUBLICATION_HELD` in `lib/tracegrid/governance/run-publication.ts`. `tests/tracegrid-run-publication-hold.test.ts` fails if the switch is turned off or if a guarded path stops reading it. Only Quintin (`quintin@tracegrid.ai`) can lift the hold, in writing, with a new entry at the top of the ledger below.

## What the hold covers

| Path | Guard |
| --- | --- |
| Operational Contradictions staged during a run (`interactive.ts` country PMESII validation, `weg-pmesii.ts`, `doctrinal-directory.ts` newer official documents) | `stageOperationalContradiction` does not queue the row in NoCodeBackend. |
| The minute drain writing a staged contradiction, and creating the Operational Contradictions table, its fields and its view | `writeStagedContradiction` drops the row before it touches Teable. |
| Learning outcomes saved after a mission ends | The learning storage boundary, `appendLearningEntry` in `lib/tracegrid/runtime/learning-io.ts`, checks each outcome and then drops it. The intake-ingestion lock governs this boundary, so this guard takes effect only once the owner approves it there. |
| STIX 2.1 observations from a completed Information Domain Analysis run, and the minute drain writing them to `IDA STIX Observations` | `queueInformationDomainLearning` in `lib/tracegrid/intelligence/stix-learning.ts` returns before building or queueing anything, and `writeStixObservations` drops a queued batch before it touches Teable. TraceGrid never creates the `IDA STIX Observations` or `IDA STIX Knowledge` tables; Teable builds them from the owner's prompt (`docs/integrations/ida-stix-learning-teable-prompt.md`). |

## What keeps running

These are not run data, so the hold leaves them alone:

- Mission Tool Map sync, which publishes configuration from the connected tools.
- Promotion of Doctrinal Directory rows the owner has marked Approved Override.
- The reference syncs: Country PMESII-PT, Combatant Media and Command Source Reference.
- Mission repository refresh, which only reads Teable.

## Ledger (newest first)

- **2026-10-15 — Quintin, Information Domain Analysis learning:** "Agreed on the learning aspect. We can have it on for all Information Domain Analysis run. Encode STIX and ensure its in the local codebase and then provide me a prompt for teable discussing these points so it know what it needs to do". This specifies the two learning tables the development hold reserves to him (`IDA STIX Observations` and `IDA STIX Knowledge`), which Teable builds from his prompt. It does not lift the hold: the hold is on, and Information Domain Analysis observations are dropped until he lifts it here.
- **2026-10-03 — Quintin, development hold:** "while dev is underway, do not create new tables in teable for runs unless I specify otherwise as we will likely continue to have interrupted runs until the app is functioning as intended and I do not want that information tainting the integrity of data in the teale contextual intelligence layer." The hold is on and held items are dropped.
