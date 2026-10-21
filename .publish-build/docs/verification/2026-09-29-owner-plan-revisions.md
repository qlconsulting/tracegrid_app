# Owner-directed mission plan revisions — 2026-09-29

The owner reported that “Include twitter in all social media searches” produced a failed chat reply without revising the collection plan. The requested authority order is owner, Mission Conductor, then specialist agents. Clear owner direction must revise the proposal; contextual conflicts must be discussed until resolved.

## Changes

- Plan discussion now requires an output or context-tool response. A known, completed text-only reply can receive one output-only formatting continuation. It cannot repeat context reads, replay an uncertain request, or skip intake accounting.
- The Conductor can revise mission requirements during plan review, including sources, objective, analysis, time window, deliverable, focus, priority and confidence. Requirement patches carry an exact quotation from the owner's conversation. Current provider eligibility and agent roles remain checked.
- Requirements, collection tasks, specialist selection, mission specification and active workspace are saved together. Previous requirements and mission snapshots remain in the owner revision audit. Human notes, cues, conversation and attached references are retained; obsolete generated prompt/qualification/optimization metadata is retired.
- Contextual conflicts and generation failures remain pending in the saved review. Acceptance is paused in both the UI and server until a replacement is saved or the owner explicitly withdraws the request. Unrelated questions do not clear it. Revisions invalidate stale acceptance requests.
- Failed replies offer an explicit retry. Reusing an old command ID never repeats generation. Historical failed replies remain recoverable; already accepted historical plans are not retroactively invalidated.
- Mandatory learning reads and failure records remain. Only an authenticated, reserved owner plan discussion treats historical failure learning as advisory. Execution and other cognitive phases retain their failure gates.
- The current requirements and owner directions reach downstream agent configuration. Clear changes do not require another permission question. Explicit acceptance of the final plan still precedes collection.
- Added `pnpm test:plan-review` and `pnpm test:plan-review-ui`; server revision regressions run in CI. The owner-authorized chat governance ledger and checksums were updated. The governance notice removed by the managed workspace refresh was restored to `teable.md`.

## Verification

**168 unique server tests passed**, comprising:

- 25 plan review and revision tests: X/Twitter addition, atomic persistence, downstream requirements, preservation of unrelated human context, revised analysis and local date/time boundaries, contextual clarification, explicit withdrawal, stale acceptance, generation failure and retry, historical failure recovery, failure-learning containment, bounded formatting completion and transport uncertainty.
- 143 broader tests across planning contracts, intake context, governance locks, learning, conductor behavior, lifecycle, cancellation, definition recovery, tool access, command authority, mission tool containment, split operations and durable storage. The changed checksum and restored governance notice were rechecked after their updates.

**Two browser scenarios passed**, using the actual CollectionPlanReview component and mission handlers with isolated storage at 1440px and 390px. Each adds X/Twitter, pauses acceptance during an active reply and clarification, preserves the clarification through refresh and an unrelated question, resolves it with an owner answer, recovers a failed reply via the retry button, and confirms no automatic acceptance or provider collection. No browser runtime errors or horizontal overflow were observed.

Lint passed for all changed production code. `git diff --check` passed. The managed Preview served the stylesheet used by browser verification.

The full TypeScript check is not clean: it reports **23 pre-existing diagnostics** in unchanged authentication, GRIDICON, intake, platform credential and test files. A compiler-host comparison against the parent commit produced the same 23 diagnostics, with no new diagnostics; the final check retained that exact diagnostic output. No unrelated type errors or locked platform files were edited.

All model replies in these tests were controlled. No live owner mission was modified, no collection provider was called, and no publication was performed. Existing failed reviews can be retried explicitly in Preview after loading the update.
