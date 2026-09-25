# Mission planning timeout and saved-work recovery — 2026-09-25

The reported `Iran test 2` failure came from several planning operations sharing one 110-second interactive step. AxiomForge successfully created the Planning Agent's definition, and the Planning Agent successfully returned a four-task draft. The time guard then stopped the Mission Conductor before its model request started. The old handling classified that local pre-dispatch stop as an uncertain outcome and exposed no recovery control.

## Saved evidence

Inspected run `conductor_63679c64-5f2c-4ddb-8cdc-f3561f36c66c`, request `0f0d8058-b140-4895-92c7-0d99b4fd41dc`, through authenticated read-only mission and registry endpoints.

| Operation | Saved result | Finished (UTC) |
| --- | --- | --- |
| a1 locked foundation | Succeeded | 2026-09-25T17:15:31.888Z |
| a2 AxiomForge specification | Succeeded; about 42 seconds | 2026-09-25T17:16:30.448Z |
| a2 plan | Succeeded; four proposed tasks; about 29 seconds | 2026-09-25T17:17:04.511Z |
| a1 plan context preparation | Failed before generation | 2026-09-25T17:17:22.682Z |
| Mission outcome | Indeterminate / Escalated; workspace retained | 2026-09-25T17:17:24.792Z |

There were no provider invocations. The a1 failure receipt (`19377a8e-1a27-4dcf-b6bf-556fb241ecc7`) contains the exact local guard error:

> This execution step exceeded its bound. Reconcile the existing operation before starting another mission.

In the inspected implementation, that specific string is thrown while constructing the cognitive context's signal, before calling the generation callback. It establishes a pre-dispatch stop for this receipt; an ordinary model timeout would not establish the same fact. Both successful planner operations and their outputs remain saved.

## Focused repair

Interactive planning now checkpoints four separate stages while retaining the existing `plan` workflow step:

1. Public planning context.
2. The Planning Agent's AxiomForge definition.
3. The Planning Agent's draft.
4. The Mission Conductor's review and task assignments.

Each explicit advance receives the existing bounded execution lease. No planning advance starts more than one generation. Applied definitions, context and the complete draft are stored between commands, and repeated command IDs or GET requests never regenerate them. Optional context reads stop starting new page requests when the remaining budget is too short.

The planning procedure is versioned to v5. Its documented learning revision addresses only recorded failures with the known pre-dispatch budget errors; unrelated learning failures continue to block execution. All current tool eligibility, source scope, mission focus, approval and independent-QA checks remain in force. Signed machine submission behavior is unchanged.

A new recovery predicate recognizes only the narrow supported case: an unended local planning run with no provider tasks, invocations or collection, no active command or running cognitive operation, exactly one matching a1 pre-dispatch failure receipt, and matching successful a2 definition/draft receipts. It validates the stored plan schema and confirms the saved definition still matches its successful output. It refuses unmatched receipts, changed definitions, invalid drafts, live legacy leases, other workspaces, later tasks, ordinary model timeouts and missing operation records.

For that verified case, the existing owner-only, idempotent planning-revision command now restores the saved draft and retains a2's applied definition. The original diagnostics and blockers remain in revision history. The UI labels this action **Resume saved planning**, explains which results will be reused, and also exposes the existing **Reconcile settled records and close** action for an owner who wants to revise the mission instead. The latter closes only the verified settled case; genuinely uncertain operations remain blocked.

## Verification

- **78 focused tests passed** across Conductor, lifecycle and mandatory learning.
- A controlled clock test models planning work exceeding the old shared lease in total, with separate context, definition, draft and review steps. Each step succeeds under its own unchanged lease; reconstructing the service and replaying prior commands do not repeat context reads or generations.
- Recovery tests reproduce the observed v4 receipt shape, verify the new pre-dispatch pause classification, preserve successful artifacts and diagnostics, enforce owner permissions and command idempotency, and resume only a1 review. Thirteen adverse state variants are rejected.
- A separate controlled closure of the verified pause preserves history and clears the active workspace without a model or provider request. Existing tests continue to reject actual uncertain operations and expired running work.
- Scoped ESLint and whitespace checks passed.
- Full TypeScript still reports the existing **32 diagnostics**; no new diagnostics were reported in the recovery module, UI change or added tests. This is not a clean build claim.
- Live GET inspection now reports `canResumePlanning: true` for the exact saved run. Its original status, timestamp, lifecycle, four cognitive receipts and zero provider invocations remain unchanged.
- Chromium verified both recovery controls and their explanatory text in the actual Preview. At 390px viewport width, document width remains 390px. Zero browser errors and **zero mission POST requests** occurred during verification; the buttons were not clicked.

## Current mission limitations

The mission includes **Dark Web** focus. The current workflow has no reviewed Dark Web collection path and will reject that coverage requirement. The repair preserves the user's scope; it does not silently remove that selection or claim support for it. The owner can close the settled run and revise the focus if a mission without Dark Web coverage is acceptable.

No live generation, provider collection, mission continuation, replanning, closure, credential change or publication was performed. The new controls require an explicit owner action. This repair addresses the reported interactive planning timeout and recovery dead end; the other execution findings in `2026-09-25-cursor-sync-reconciliation.md` remain separate limitations.

Session evidence: `/tmp/iran-test2-diagnostics.json`, `/tmp/iran-test2-after.json`, `/tmp/planning-checkpoints-final-tests.log`, `/tmp/planning-checkpoints-types-final.log`, `/tmp/planning-checkpoints-lint.log`, and `/tmp/planning-recovery-browser.json`.
