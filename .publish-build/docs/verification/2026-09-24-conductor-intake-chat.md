# Mission Conductor intake: prompt button and conversational updates

## Behavior

AxiomForge now has a direct **Generate AxiomForge prompt** button. There is no enable switch. Empty input produces an actionable message without a preparation/model request. The server requires human direction, a grounded objective, and at least three grounded Who/What/When/Where/Why descriptors before calling the prompt generator. Source-only material cannot substitute for a user objective.

Chat is optional. A mission description and grounded details can generate a prompt without sending a chat message. The button uses current inputs; it does not start a mission. Editing relevant inputs invalidates the artifact. Run mission reviews the current request without automatically regenerating an optional prompt; it retains an already valid prompt.

Optional conversation now proposes and updates the mission name, description/end state, collection focus, keywords, and explicitly requested source/date/timezone constraints. Updates occur through the existing paused-input cue review and explicit request review. Generated form values are tracked separately from manually owned values and source proposals. Refinements can update prior chat-owned fields, while manual edits and deliberate blanks stay authoritative. Source text cannot authorize chat updates. Removal directives are grounded in the latest human turn. Priority, confidence, feature outputs, credentials, tools, and permissions are not inferred or changed by chat suggestions.

Exact quotes must come from the latest chat direction. Dates require literal, valid calendar dates; timezones must be stated. Relative/ambiguous dates are not silently converted to collection boundaries. Derived form text is excluded from authoritative human request text, preventing duplicated requests and self-triggering cue loops. Stale asynchronous results do not overwrite subsequent edits.

The server and browser apply the same field merge. The existing durable intake record stores a digest of the resulting prepared form. Readiness accepts that exact form and rejects unreviewed modifications. Grounding is rechecked after the merge: removing a date constraint cannot leave an obsolete When descriptor satisfying the three-detail gate.

## Conductor execution and credits

Intake continues through `store.runCognitive('a1', ...)`, not a separate unguided chat agent. The existing runner loads and verifies the locked Mission Conductor foundation, applies system/doctrine/specification artifacts and methodology RAG, execution-loop guidance, required Refract and selected skills, isolated Success/Failure learning, configuration rechecks, durable run reservations, handoffs, and learning outcomes. The foundation and runtime runner were not replaced by this change.

Source review and request/cue reasoning use the app's configured `TEABLE_AI_API_BASE_URL` / `TEABLE_AI_API_KEY` credit endpoint, with no provider fallback. These details remain server-side; visible branding stays TraceGrid/AxiomForge.

AxiomForge remains the existing prompt-generation integration. Its request now includes the full resolved Conductor configuration and learning review in the reasoning context. The reviewed AxiomForge implementation uses its Teable-credit AI endpoint. This task did not change or deploy that sibling app, rotate keys, or make a live paid generation request.

These checks verify supplied governance and observable execution records. They do not claim to inspect private model deliberation or prove live model compliance with every reasoning step.

## Verification

- Seven new regressions cover dynamic refinement, ownership and clearing, source-instruction rejection, empty/2-of-5/3-of-5 gates, prepared-form receipt validation/reuse, manual entry without chat, removal of date grounding, and actual SDK requests against a controlled Teable-credit endpoint.
- The credit-path test executes the real Conductor intake service and AI client against a stub endpoint, checking the model request contains the full foundation, artifacts, methodology RAG, loop guidance, and Refract. It uses no real credentials or live model endpoint.
- Existing full regression suite and the five Mission-parity regressions pass in the current working tree.
- Controlled authenticated Preview checks pass at desktop and 390px: no toggle, empty-input feedback with zero requests, 2/5 blocked prompt, 3/5 artifact, no-chat entry, automatic fields/refinements, manual values and blanks, no self-triggering loop, late edits, duplicate-click guard, artifact save/reload, invalidation, and Run mission without automatic prompt regeneration.
- Browser requests that could generate, save, or start were intercepted. No live mission, provider collection, or operational workspace mutation was performed.
- Production build and scoped lint pass. Type checking remains limited by the same four platform auth/credential errors; changed intake files introduce none.
- After the build, the managed Preview server stopped responding. The final browser recheck passed using the actual components, unchanged app shell and production CSS in an isolated harness. Earlier authenticated Preview checks passed, but a fresh post-build authenticated HTTP result is not claimed. No duplicate server was started.

Concurrent integration/runtime edits were preserved outside this scoped change. No publication was requested or performed.
