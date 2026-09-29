# AxiomForge prompt-button feedback verification — 2026-09-28

## Observed failure

The latest saved prompt preparation (`63fd40eb-f4dd-46f6-af1c-9ef2f408c386`, created `2026-09-28T21:30:33.619Z`) reached the server and completed its intake review. Its qualification had five grounded descriptors, `objective: null`, and `ready: false`; it had no prompt artifact. The associated cognitive run was an intake review, not prompt generation. Its clarification was: “What should TraceGrid investigate or produce for you?”

This was not a missing click handler or another stale intake reservation. The server stopped at the existing objective gate. The client returned the button to its idle label and showed the explanation only in the distant request conversation/error area, making the generator appear to do nothing. Empty-input validation was also reduced to an unhelpful generic preparation error.

The journal inspection used read-only queries. It did not replay that request, modify the saved operation, generate a new paid prompt, or change any mission.

## Repair

`components/tracegrid/GroundedRequest.tsx` now places feedback in an accessible, named prompt-generator region:

- Immediate progress explains that objective/context review precedes generation; the button remains disabled while processing.
- An unmet gate reports the grounded-cue count and the missing objective or context alongside the button.
- Existing suggested-objective adoption remains explicit. The notice points to “Use this as my objective” when a suggested description is present and provides an “Edit mission objective” focus/scroll control.
- Blank-input and overlength validation give actionable local messages. Other failures retain public error sanitization.
- Pending preparations explain checking the saved request for unchanged inputs. Existing request-ID reuse is preserved.
- Success confirms that Mission Description contains the editable master prompt and that task/rubric artifacts are available. Editing after generation invalidates that success display and the existing prompt receipt.
- Source extraction/review and saved-workspace loading explain why generation is temporarily unavailable.

No server qualification rules, generation contracts, model settings, optimizer formulas, native-intake boundaries, recovery rules, or approval requirements changed. Existing protections prevent late results from overwriting newer edits. Generation still does not execute a mission.

Restored `teable.md` exactly to its approved `95890ee` content after the managed baseline removed its governance section and two verified metadata annotations. All eight governance fingerprints remain unchanged.

## Validation

- **73/73 tests in 15 files passed**, covering all eight governance locks plus intake, prompt/chat preparation, organic Axiom generation, refinement, submission, native scraping, and generation recovery.
- **12 new browser scenarios passed** using the actual GroundedRequest and MissionSettings components at 1440px and 390px: blank input; source context plus human search hints without a confirmed objective, followed by explicit adoption and successful generation; insufficient grounded cues; pending same-request checks; sanitized request failure; and human edits during a pending response.
- The new browser harness uses an isolated service/journal with controlled generation and response fixtures. It verifies zero tool invocations, zero mission runs, no MCP connections, no browser exceptions, and no horizontal overflow. The pending check sends an identical request ID and body. It does not establish live model output quality or production deployment behavior.
- **Eight existing browser groups passed** for blank intake, refinement, intake chat and collection-plan chat at both widths, including generated-description placement, artifact expansion, acceptance, deliberate clears and late human edits.
- Both changed code/test files passed ESLint. Whitespace checks passed.
- No full-project TypeScript check, production build, paid prompt generation, scraper submission, or publication was performed for this UI repair.

The repair is available in Preview. The previously published release is unchanged.
