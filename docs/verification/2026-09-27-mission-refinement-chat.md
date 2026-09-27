# Mission refinement cards and Conductor conversations

## Result

Mission settings now renders the AxiomForge prompt generator immediately after Mission Description, followed by Request completeness. The two cards retain their existing markup, styling, cue controls, generated prompt artifacts, loading/disabled behavior and grounding requirements. The generator uses the current mission inputs and remains an explicit optional action.

The TraceGrid intake chat remains between source intake and the existing feature/settings sections. Its header, conversation bubbles, composer and controls retain their presentation. A shared `ConductorChat` component gives the Collection page the same conversation presentation while keeping each caller's separate state and authorization rules.

The existing Mission Conductor intake service continues to propose grounded fields from current human inputs and chat. Automatic cues can fill untouched fields before Send; sending confirms the current request. Later chat can refine earlier suggestions. Manually edited fields, deliberate blanks and removals take priority, including edits made while a response is pending.

Collection-plan discussion continues through the existing owner-scoped service. An in-scope change saves a new plan version, retains the conversation and returns to review. A chat message saying “approve” cannot accept a plan or start collection. Explicit acceptance of the current version remains required. Completed/cancelled or already accepted plan discussions retain their existing edit restrictions.

## State preservation

- The original `GroundedRequest` controller still owns preparation, prompt generation and cue editing. It renders the moved cards through a slot in Mission settings instead of creating a second controller or generation flow.
- Saving no longer remounts Mission settings. Open prompt artifacts and the selected cue editor remain open. New mission explicitly resets the preparation subtree.
- Current qualification invalidation, source provenance, human ownership and idempotent operation handling remain unchanged.
- The two known local “inputs changed” errors now retain their explanatory wording in the safe error mapper. Upstream diagnostics still receive the existing public-safe treatment.

No locked governance source, hash, fingerprint or approval ledger changed. The guide-only regeneration in `bca31f5` removed the owner-governance notice and listed-role documentation; those exact previously reviewed passages were restored from `a310e89`.

## Verification

- **112 tests across 14 files passed**, covering grounded intake, dynamic fill, human edits and clears, prompt generation, mission submission, plan discussion/versioning, source provenance, customer boundaries and all four governance locks.
- **10 Chromium scenario groups passed**: four new desktop/mobile intake and collection-chat groups, three long-source ingestion groups and three customer/admin controls groups.
- The new browser harness renders the actual `MissionIntake` and `CollectionPlanReview` components with the managed Preview stylesheet. It uses the actual intake and plan services/handlers backed by an isolated journal, controlled identities, controlled model responses and no provider dispatch.
- Browser checks confirm card order; chat-driven automatic field filling; subsequent refinement; manual title and keyword-clear priority; generation from the current manually edited description; open prompt and cue-editor state after saving; reset on New mission; and preservation of edits made during a pending review.
- Collection checks confirm an actual saved revision from version 1 to 2, durable conversation after reload, and no acceptance, assignments or collection calls from either a change request or chat saying “approve.”
- Scoped lint passed for seven changed application/test files. Whitespace checks passed.
- TypeScript retains the same **28 pre-existing diagnostics**, with none in these changed components. A clean full-project typecheck is not claimed.
- Managed Preview `/login` returned HTTP 200. Desktop/mobile screenshots were inspected for the relocated cards and plan conversation.

Run the new browser coverage against a running managed Preview with `pnpm test:mission-chat-ui`. It uses controlled model replies and isolated records; it does not establish native authenticated production or live-model end-to-end completion.

No production mission, collection task or provider call was performed. This change is saved for Preview and is not a new publication; version 113 remains the last verified published release.
