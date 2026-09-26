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
| `lib/tracegrid/vader/gridicon-deliverables.ts` | Sole supported QA/QC guard for GRIDICON output in deliverables. |
| `components/tracegrid/GridiconBadge.tsx` | Sole supported UI surface. |
| `automation/gridicon-weekly.mjs` | Weekly convergence receipt and lexicon auto-promotion. |
| `docs/governance/gridicon-lock.md` | This document. |
| `tests/tracegrid-gridicon-behavior.test.ts` | Behavioural assertions on agent contracts, deliverables guard, UI badge, weekly automation, and governance docs. |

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

## Weekly automation exception

**One and only one exception to the human-review requirement:** `automation/gridicon-weekly.mjs`. The weekly regeneration script may auto-promote a changed lexicon and update the SHA-256 hashes inside `tests/tracegrid-gridicon-lock.test.ts` in the same run, without waiting for owner approval. This exception exists so weekly convergence updates do not lag behind fresh benchmark or seed changes.

The exception is strictly bounded:

- **Auto-promotable set = the lexicon JSON only.** `automation/gridicon-weekly.mjs` maintains a constant `AUTO_PROMOTABLE_PATHS` that contains exactly one entry: `src/localization_sandbox/gridicon_production_lexicon.json`. That set is the entire universe of files the automation may auto-promote.
- **Boundary violation refuses promotion.** If the automation detects a hash change on any governed file outside `AUTO_PROMOTABLE_PATHS`, it refuses to promote anything, exits non-zero, and records the violation in the receipt as `boundary_violation: true` with the offending paths listed. Owner approval is required to resolve.
- Every auto-promotion is documented. The receipt at `docs/verification/gridicon-weekly-YYYY-MM-DD.json` lists every governed file, its before hash, its after hash, the in-scope changes, the out-of-scope changes, and the full stdout/stderr tail of the convergence engine.
- The exception applies only to `automation/gridicon-weekly.mjs`. No other automation, no Teable workflow, no Cursor agent, and no manual editor is exempt.
- The convergence engine must exit `0` and satisfy every threshold. If convergence fails, no promotion happens; the receipt records the failure and exits non-zero.
- The exception does not authorise silent edits to any file listed in the governed set above. It authorises only lexicon regeneration plus the paired hash bump inside `tests/tracegrid-gridicon-lock.test.ts`. Any change to `automation/gridicon-weekly.mjs`, `docs/governance/gridicon-lock.md`, `tests/tracegrid-gridicon-behavior.test.ts`, or the governed TypeScript/JSX files requires explicit owner approval as any other governed change.
- The receipt is part of the audit trail. Removing or altering a receipt after the fact requires owner approval.

## How the lock is enforced

`tests/tracegrid-gridicon-lock.test.ts` computes the SHA-256 of every governed file and compares it to a frozen constant. The test fails with a clear diff whenever any file changes. The `test:gridicon-lock` npm script exists so any CI job or pre-merge check can run just this test in ~50 ms.

If a Cursor agent proposes a change to any governed file, CI blocks the PR. If a Teable automation attempts to write a governed file, the write must go through a human-approved PR that includes the corresponding test hash update. There is no other path.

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
