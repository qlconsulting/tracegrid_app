# GRIDICON governance lock (hard)

GRIDICON is hard-governing logic. Its lexicon, scorer, handoff enricher, UI badge, and weekly regeneration script are locked. **Nothing here may be altered inside Cursor or Teable without explicit written approval from the repository owner.**

## Scope of the lock

The following files are governed and their SHA-256 hashes are enforced by `tests/tracegrid-gridicon-lock.test.ts`:

| Path | Purpose |
| --- | --- |
| `src/localization_sandbox/gridicon_production_lexicon.json` | Frozen convergence artifact. 65 entries across 19 languages. |
| `lib/tracegrid/vader/gridicon-lexicon.ts` | TypeScript loader for the lexicon. |
| `lib/tracegrid/vader/gridicon-score.ts` | Framework classifier + cross-cultural grouping. |
| `lib/tracegrid/vader/gridicon-handoff.ts` | Sole supported enricher for handoff records. |
| `components/tracegrid/GridiconBadge.tsx` | Sole supported UI surface. |
| `automation/gridicon-weekly.mjs` | Weekly convergence receipt, no auto-promotion. |
| `docs/governance/gridicon-lock.md` | This document. |

Any edit to any of these files — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test will fail. The failing hash test blocks CI. That block is intentional. It exists so no automated tool (Cursor agent, Teable automation, or any downstream integration) can silently drift GRIDICON off its convergence receipt.

## What is prohibited without explicit owner approval

- Adding, removing, or changing any entry in `gridicon_production_lexicon.json`.
- Rewriting any of the governed TypeScript or JSX files listed above.
- Rewriting `automation/gridicon-weekly.mjs`, including turning on auto-promotion.
- Introducing a second scorer, a second handoff enricher, or a second UI badge.
- Consuming GRIDICON output outside the sanctioned entry point (`attachGridiconToHandoff`).
- Treating `framework_category` as evidence in `evidence.records` without a paired quotation.
- Widening a12's mediums (`lib/tracegrid/agent-contracts.ts`, entry `a12`) to include private channels or new mediums.
- Regenerating a1's locked foundation.
- Reducing the 77-slot Rival Ads cap.
- Removing the `english_regression_certified: true` field from the handoff block.
- Removing the `boundary_notice` string exported from `gridicon-handoff.ts`.

## What is permitted with owner approval

- Regenerating the lexicon by running the Python convergence engine (`python3 src/localization_sandbox/gridicon_optimizer.py`) with fresh benchmark data or an updated seed. The new lexicon must clear every convergence threshold (0 English regression, 0 runtime failures, σ < 0.02, coverage > 98%, 0 perturbation OOB). Only then may the SHA-256 hashes in `tests/tracegrid-gridicon-lock.test.ts` be updated to match, in the same commit that ships the new lexicon.
- Adding new callers of `attachGridiconToHandoff`. The handoff enricher itself does not change; new call sites are additive.
- Placing `<GridiconBadge>` alongside additional quotations in the UI. The component itself does not change.
- Updating the `docs/governance/gridicon-lock.md` document to add clarifications — but only when accompanied by a matching test hash update explicitly approved by the owner.

## Approved managed automation — 26 September 2026

Repository owner Quintin explicitly approved: “For the GRIDCON lock, I give approval for Teable to manage automation to ensure it can run consistently”. This refers to GRIDICON and authorizes the managed weekly schedule, dependency setup, execution, receipts, and reliability changes shipped with this approval. Teable may execute this approved runner on subsequent scheduled runs without requesting the same operational approval again.

The managed job uses a fresh app-source snapshot and an isolated temporary copy of the Python sandbox. It produces a candidate lexicon, convergence report, logs, and a receipt; it never writes a candidate over the production lexicon. A three-minute child-process deadline, nonzero failure status, explicit metric validation, and overlapping-run prevention govern execution. Python dependencies are pinned in `automation/gridicon-requirements.txt`. Artifacts are retained in the routine's run conversation, including failures; native routine history tracks executions.

This approval covers the changes to `automation/gridicon-weekly.mjs` and this document, with matching hashes in the lock test. It does not auto-promote new scoring data or relax convergence thresholds. Production lexicon/scorer/handoff/badge changes still follow the separate approval procedure below. The weekly job can run and produce review candidates while that production lock remains enforced.

## How the lock is enforced

`tests/tracegrid-gridicon-lock.test.ts` computes the SHA-256 of every governed file and compares it to a frozen constant. The test fails with a clear diff whenever any file changes. The `test:gridicon-lock` npm script exists so any CI job or pre-merge check can run just this test in ~50 ms.

If a Cursor agent proposes an unapproved change to any governed file, CI blocks the PR. A Teable automation that changes a governed production artifact must use a human-approved change with the corresponding test hash update. The owner-approved managed runner above writes only isolated candidates and execution receipts; those scheduled executions do not require a new approval.

## How to request an approved change

1. Open a draft pull request that describes exactly which governed file must change and why.
2. Include the fresh convergence receipt from `python3 src/localization_sandbox/gridicon_optimizer.py` in the PR body (paste the final iteration line).
3. Update `tests/tracegrid-gridicon-lock.test.ts` with the new SHA-256 hash in the same commit.
4. Wait for the repository owner's explicit written approval. Approvals are commit-scoped; a prior approval does not authorise a subsequent change.

## Non-goals

The lock does not:

- Prevent scoring more quotations. Additional call sites of `attachGridiconToHandoff` are fine.
- Prevent adding new UI surfaces that display GRIDICON output. Additional placements of `<GridiconBadge>` are fine.
- Prevent extending the sandbox at `src/localization_sandbox/` outside the governed set (new benchmarks, new tests, new experiments). Only the specific files enumerated above are frozen.
- Prevent GRIDICON from being enabled in mission execution. Enablement is a separate, approved workflow described in the implementation plan.
