# Cancellation returns to a blank mission intake — 26 September 2026

Request: when a user cancels a mission, preserve it in Admin → Mission history and load a blank intake for the next mission.

The existing durable cancellation transaction already saves the cancelled outcome, input snapshot, plan, outputs and evidence references, then clears the active workspace in that same commit. The missing behavior was the browser handoff: the run URL or Collection view remained open after that reset.

## Behavior

- Both Mission Conductor and Collection use the same cancellation control. After a saved `cancelled` result with `lifecycle.ended` and `workspaceResetAt`, the control replaces the current document with `/mission?cancelled=1`. The new page loads the already-cleared durable workspace, discarding the previous run URL, local form/component state and pending submission state. It does not make another reset request.
- A notice links directly to `/admin?tab=history`; Admin opens its Mission history tab for that link. History refreshes on mission/workspace update events and includes the cancelled status.
- A cancellation requested during execution waits for the current outcome to be saved. The shared control observes the final result and opens the new intake then. A session-scoped mission ID preserves this return intention across reloads, including when the operation finishes before the page loads again.
- Opening an already-cancelled mission from history does not trigger this transition or reset a newer draft. History remains available for review.
- Failed cancellation saves preserve the active view. Unknown outcomes retain existing reconciliation requirements. If the fresh workspace cannot load, the intake remains disabled and shows the existing persistence warning.

## Verification

- `CANCELLATION_UI_FIXTURE=/tmp/tracegrid-cancellation-fixture.json pnpm test:cancellation`: **100 passed**. Added assertions that the archive exactly preserves the original workspace, all active draft fields reset to the initial workspace, and the Admin history API returns the cancelled mission. Existing atomic-save, in-flight settlement, authorization, replay and reconciliation tests remain passing.
- `node tests/tracegrid-cancellation.browser.cjs`: **7 scenarios passed**, with controlled browser API responses generated from the real cancellation test fixture. The app's existing development-only login was used; no live mission was cancelled and no external provider/AI operation ran.
  1. Desktop cancellation opens blank intake, including default priority/confidence and cleared collection focus; Admin history exposes the cancelled record and can reopen it without redirecting.
  2. Mobile Collection cancellation opens blank intake without horizontal overflow.
  3. In-flight cancellation retains its pending screen until settlement, then opens the intake without another command.
  4. Reloading a pending cancellation after settlement recovers the intake transition.
  5. Cancellation save failure retains the mission.
  6. Reviewing cancelled history preserves a newer draft.
  7. Workspace read failure keeps new execution disabled and does not show a successful ready-intake notice.
- Scoped ESLint and `git diff --check` passed. The browser scenarios reported no client runtime errors.
- Full TypeScript checking reports **31 diagnostics outside the edited files**, in platform/auth code, GRIDICON, intake suggestion modules and other tests. There are no diagnostics in the changed components or cancellation test. A clean full typecheck or production build is not claimed.

No GRIDICON governed file or frozen hash was changed. This request updates Preview; production publication was not requested.
