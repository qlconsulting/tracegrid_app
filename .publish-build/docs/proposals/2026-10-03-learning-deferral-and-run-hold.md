# Learning always waits for the mission to end, and the development hold reaches learning

Status: prepared, not applied. It needs Quintin's approval of this exact change, because it changes the learning policy, which the standing approval for mission-execution fixes does not cover.

## Owner requests

- “Failrues and succeses or learning is for the teable intelligence contextual layer to continuously improve agents to make the system more efficient but is not something that should be reflected in the app until teable makes those necessary adjustment based on success/failure review which is why learning does not kick in to post mission execution and completion”
- “while dev is underway, do not create new tables in teable for runs unless I specify otherwise as we will likely continue to have interrupted runs until the app is functioning as intended and I do not want that information tainting the integrity of data in the teale contextual intelligence layer.”

## What changes

The patch is `docs/proposals/2026-10-03-learning-deferral-and-run-hold.patch` (SHA-256 `3a0bcce79b1d22e12ff8f5b8f2ce59d00bc502ffc02b5fb616792097bc9c4520`). It applies cleanly to commit `039405e`.

- `lib/tracegrid/runtime/durable-store.ts`: learning is always deferred. Today, administrator test tasks, cognitive runs and missions without a learning policy read the success and failure tables while they run, and a recorded failure can stop them. After the change, every tool run and cognitive run gets the deferred receipt and reads no learning. `beforeLearning`, the failure pre-read and the `reviewMethod` calls are removed. Outcomes are saved only for an ended Conductor mission (through `conductorSaveLearning`, as today), or for a mission without a Conductor run once none of its tasks or generations is still open.
- `lib/tracegrid/runtime/learning-io.ts`: while `RUN_PUBLICATION_HELD` is on, the learning storage boundary still runs its ownership and integrity checks, then drops the outcome instead of queueing it for Teable. The store clears it from pending learning, so nothing builds up and nothing reaches Teable later.
- `docs/governance/intake-ingestion-lock.md`: a new ledger entry at the top, quoting both requests.
- `tests/tracegrid-intake-ingestion-lock.test.ts`: the new fingerprint, plus a test asserting the always-deferred wiring and the hold guard.

The unlocked part of the hold is already committed in `039405e`. Staged Operational Contradictions are neither queued nor written, and the table is never created. The switch is in `lib/tracegrid/governance/run-publication.ts`, and its ledger is in `docs/governance/run-publication-hold.md`.

## Hashes

| File | Old SHA-256 | New SHA-256 |
| --- | --- | --- |
| `lib/tracegrid/runtime/durable-store.ts` | `43a68c64ecaece7aba8c8780c7198756d103c349a570b2c7d8590f3440400e32` | `a128db21a0cd21a379f2d9fee85d2dd53f92b89dac1fb7c2838de5c2a48c0eab` |
| `lib/tracegrid/runtime/learning-io.ts` | `e5fa68f3a709b52f9c3ce98552c10cecf77603084c6365202e83ce9cd79ec5a8` | `5b8fc08ea4f0d49a48522e89b2c51aa83ff67b9d46e1cfe8042210025d8f5fed` |
| `docs/governance/intake-ingestion-lock.md` | `1461e3aca151c6ba1ef7a86a07750b9f352961b578f8dd7dc198b983e699e241` | `09a6844762e2dd26ba720204a053fd72a96c9aa4a9f307b83fd08c3453555d72` |
| `tests/tracegrid-intake-ingestion-lock.test.ts` | `4e43f0467678fbf53a50a3cc43a2a46ce606f5597840b1fc6cbb8bc5a359bdfd` | `c9e4de383d44aa02f257d05fa54d17b85cec43e6907f135844bdf459f5d7b701` |

The intake-ingestion fingerprint changes from `1960ff593d20ddbba13ea1e50f0d6000594ed3b3b5a7e83e85a83cacc525799c` to `82264b3290d3d313b9b9d9a41fdf4ec1e9f93e330d22b67ecbc779f4518b901d`. That fingerprint covers 26 paths plus the policy document. No other lock fingerprints these files, and CODEOWNERS and the axiom lock are untouched.

## Verification

These checks ran in a temporary worktree outside the repository.

- All 9 lock test files pass: 42 tests.
- The type-check reports the same 33 errors as the current branch, none of them in these files.
- Compared with the current branch's full suite, 7 tests fail only because of this change. Each asserts the learning behaviour being removed, so it would be updated or retired in the same commit:
  - `tests/tracegrid-learning.test.ts`, four tests: "success persists reviews and deduplicates templates with conductor tasking oversight", "known failures block repeats; a substantive documented revision may execute", "missing or unreadable learning storage blocks dispatch", and "cognitive generation receives mandatory learning and records successes and failures".
  - `tests/tracegrid-conductor.test.ts`: "plan-only cognitive runs also load the Conductor foundation after mandatory learning review".
  - `tests/tracegrid-definition-recovery.test.ts`: "only proven untouched planner preparation receives the resume affordance" and "a new unknown failure still blocks generation after an explicit resume". Both set up their scenario with a recorded learning failure that stops planner definition, which can no longer happen during a run.

## What the owner would notice

No run stops or changes because of an earlier success or failure, and while the hold is on, no learning, contradiction or other run data reaches Teable, even after a mission ends.
