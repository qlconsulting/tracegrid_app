# Visible mission cancellation — 26 September 2026

## Result

The current mission has a visible **Cancel mission** action on Mission Conductor and Collection, including during active execution. Mission Conductor opens the current workspace's run directly. A named confirmation offers **Keep mission** or **Confirm cancellation**, explains that an active step can finish, and states that evidence/history are preserved and completed external actions are not undone.

The owner cancellation command now persists intent when an operation is active. New step claims, plan acceptance/discussion, replanning/definition recovery and task approval cannot release more execution after that request. Existing work is allowed to save its real outcome. The next normal step or plan-discussion checkpoint closes as **Cancelled**, retains outputs and evidence, cancels queued tasks, archives the workspace and clears it atomically. The subsequent mission repository projection uses the committed outcome, so a cancellation that wins the final-report checkpoint is not published there as completed.

An uncertain outcome does not become a settled cancellation. The existing reconciliation guards still reject running or unknown provider/model outcomes. An expired, provably settled step or plan discussion exposes **Reconcile settled records and cancel**. GETs never finalize a request or replay work. Ended historical results retain their original status.

The browser stops its automatic advance loop when cancellation is confirmed, polls the saved pending state, and rejects older status responses. Save failures remain visible and do not claim cancellation succeeded. Server-side owner and same-origin checks remain authoritative.

## Verification

- `pnpm test:cancellation`: **100 passed**, including cancellation, existing lifecycle/conductor/plan-review regressions and both GRIDICON integrity tests.
- Controlled cancellation tests cover owner/cross-origin rejection, plan-review cancellation, generation in flight, plan discussion in flight, exact-task approval, dispatched provider evidence preservation, store reconstruction/idempotency, unknown outcomes, expired settled discussion reconciliation and cancellation during final report acceptance.
- Six Playwright scenarios passed against the actual preview UI with controlled API responses: desktop mission, mobile Collection at 390px, direct active workspace, cancellation during automatic execution, pending cancellation across reload, and persistence failure. Each had zero uncaught browser exceptions and no horizontal overflow. **Keep mission** sent no command. The running scenario made one advance and one cancel request, with no subsequent advance.
- Scoped ESLint and `git diff --check` passed.
- Full TypeScript checking still reports the same 12 pre-existing platform/GRIDICON diagnostics. No cancellation module introduced a diagnostic. No frozen GRIDICON file or enforced hash changed.

## Boundaries

These tests use controlled models/providers and an in-memory journal; browser API mutations are intercepted. They do not cancel a real mission, make live provider calls, prove a fresh end-to-end intelligence run, or modify the previously saved CDC receipt.

The sandbox restart removed the uncommitted patch. It was restored from exact recorded tool edits only after every original text region matched the new baseline; tests were then run again. Incoming synchronized files were preserved.

The change is committed for Preview. This request did not publish a production release. Production use requires the matching server/client release, including the cancellation-aware step claims and checkpoint handling.
