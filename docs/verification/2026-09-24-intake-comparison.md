# StratSight and TraceGrid intake behavior comparison

Reviewed September 24, 2026. TraceGrid application baseline: `aaa411202220277a0b508e7e1c744d86af5ffe59`. StratSight: current 229-file saved-code snapshot obtained with `teable app get-code --app-id appaUpTBki7H5VMY1FQ`. This is a behavior and failure analysis, beyond the wording of the intake questions. Application code was not changed during this review.

## Findings that explain the intake problems

### 1. Public URLs follow different retrieval paths — high priority, confirmed

StratSight's `lib/source-recovery.ts:retrieveSourceWithRecovery()` validates the public destination, calls `retrievePublicSource()`, and invokes TraceGrid browser recovery only after a classified recoverable failure. Its direct path can read public HTML, text, and supported documents without a registered browser tool.

TraceGrid's `lib/tracegrid/intake/handler.ts` sends every `source-url` operation directly to `retrieval.retrieve()`. The source-retrieval service requires an eligible existing Notte or rtrvr reader. Its separate HEAD requests verify redirects; they do not retrieve and extract a page body as a normal source path.

The live registry inspected at 03:15 UTC had 10 connections, 77 tools and zero permanent grants. Two saved source-retrieval records were blocked with these exact reasons:

- `notte has no registered single-call public-page reader. Browser creation, navigation and interaction are outside this request.`
- `rtrvr's public-page tool is classified unknown. This request authorizes only an existing read-effect contract.`

A third saved retrieval was indeterminate and was left untouched. No uncertain work was replayed.

A controlled call to the actual TraceGrid intake handler confirmed that a public URL invokes the browser-recovery dependency and returns HTTP 422 when that dependency is blocked. A page that StratSight can extract directly can therefore fail at TraceGrid intake before its content is reviewed.

Zero permanent grants do not independently block native mission planning: `conductor/store.ts:validGrant()` treats eligible tools as candidates and creates mission-specific grants after planning. Public-source recovery uses a different rule and requires an existing exact grant. Those two authorization paths must not be conflated.

Recommended correction: add a governed direct public-source extraction path, then retain Notte-first/rtrvr recovery for confirmed recoverable failures. Preserve public-address and redirect checks, content bounds, durable recovery IDs, exact grants, and uncertainty handling.

### 2. The primary button and readiness state are disconnected — high priority, reproduced in the browser

StratSight's `IntakePortal.jsx:handleAnalyze()` checks the current qualification and receipt. If missing, stale, expired, or lacking the requested prompt, it calls `converse('chat'|'prompt', true)` before submission. Its main button performs preparation and submission as one explicit user action.

TraceGrid's `MissionIntake.jsx:initializeCollection()` instead:

1. Parses the separate mission form.
2. Rejects a missing name, description under 20 characters, empty collection focus, or reversed dates.
3. Requires an existing `qualificationId` and `qualification.ready`.
4. Saves the draft and submits the mission.

It never asks the request workspace to perform the missing qualification. Meanwhile, `GroundedRequest.tsx` shows "Request ready" using qualification alone, without checking the launch schema. Source-free chat also does not automatically fill a mission name or collection focus.

Browser reproduction using controlled API responses:

- A valid form without a receipt: Run mission displayed `Review the grounded mission details before running the mission.` No qualification request or mission start occurred.
- A qualified request with empty name/focus displayed `Request ready. Your source, objective and selected scope will be assessed together.`
- Run mission then displayed `Enter a mission name.`
- After filling the name, it displayed `Select at least one collection focus.`
- After choosing the focus, it required review again because those edits invalidate the qualification.

The real qualification and mission-schema functions independently reproduced `ready: true` alongside both missing-name and missing-focus errors.

Recommended correction: share one preparation/launch readiness calculation; show all missing requirements together; have Run mission explicitly qualify the final current draft before launch. Keep the additional TraceGrid fields, server receipt checks, revision checks, and exact human objective.

### 3. Suggested dates become execution restrictions before adoption — high priority, confirmed in actual conversion functions

TraceGrid's `scopeText()` intentionally excludes source-suggested start/end dates while they remain machine-owned. However, `localMissionInput()` unconditionally converts `mission.startDate` and `mission.endDate` into `missionRequest.searchScope.start/end`.

Controlled reproduction:

- Source review proposed September 24–25, 2026.
- `autoFields` still included `startDate` and `endDate`.
- `scopeText()` returned an empty string.
- `localMissionInput()` nevertheless set `start` to `2026-09-24T07:00:00.000Z` and `end` to `2026-09-26T06:59:59.999Z` for America/Los_Angeles.

`verifyCollectedEvidence()` treats those values as hard publication-date constraints. Source event dates can therefore turn into publication filters, excluding useful evidence or failing validation even though the qualification's scope text excluded them.

StratSight reviews and submits the same explicit `searchScope`; its source-review operation updates source cues rather than inserting dates into a separate mission form.

Recommended correction: use the same effective scope for qualification, prompt generation, submission, and evidence validation. Keep suggested dates separate until the user's acceptance establishes the collection window. Distinguish event dates from publication-date filters.

### 4. A previous intake generation failure can block a different source — high priority, conditional defect reproduced

StratSight uses session locks, bounded background-review caching, and intake receipts. TraceGrid additionally runs source review, cue preview, qualification, and prompt generation through the Mission Conductor's durable cognitive execution and isolated learning.

`runtime/learning.ts:reviewMethod()` refuses an identical failed method key. Related failures also require a substantive documented revision. Intake methodologies use a stable phase/contract/parameter shape and effective agent configuration; changing only the article does not change that method.

Controlled reproduction with the real intake service and durable store, backed by an in-memory journal:

1. One source-review generation failed after simulated interruption; its intake status became indeterminate.
2. A new source and new request ID were submitted.
3. The new operation became blocked before any second generation, with `This method has a documented failure. Change the procedure, contract or configuration and document how the revision addresses it.`

This is not evidence that the current user's live intake has encountered that exact failure. It demonstrates why a generic retry or replacing a URL may fail to restore preparation after a recorded failure. Mandatory learning also makes intake dependent on the journal, learning repositories, and the availability of a1; StratSight performs its initial qualification without that TraceGrid cognitive reservation.

Recommended correction: expose a governed recovery/revision path that distinguishes unresolved dispatch, infrastructure failure, and a deficient method. Retain mandatory learning and prohibit automatic replay of uncertain work. A new UUID alone must never be treated as permission to repeat an uncertain operation.

### 5. Reviewing a full conversation can invalidate its own new receipt — medium priority, confirmed

In `GroundedRequest.tsx:send()`, a review with no new draft text can submit an existing 12-message history unchanged. Once the review completes, the UI appends the assistant's answer using `messages.slice(-11)`, which may remove the oldest user message.

`intakeSnapshot()` includes user messages in the qualification digest. The saved receipt then refers to the pre-truncation conversation, while the displayed draft has a different digest. The UI retains `qualification.ready: true`, but `store.intakeReady()` rejects it.

Controlled reproduction used six user messages and six assistant messages. The review succeeded; appending its answer reduced the retained user-message count from six to five. The actual durable-store readiness check accepted the pre-append draft and rejected the post-append draft.

StratSight's corresponding `converse()` appends messages without this 12-message truncation, and its request key excludes assistant messages.

Recommended correction: decide and apply conversation retention before qualification, then preserve that exact user-message sequence when adding the assistant response. Test repeated Review request and prompt generation with a full conversation.

### 6. Optional AxiomForge settings are inconsistent in the mission handoff — medium priority, confirmed with an important boundary

StratSight explicitly forwards the user's `axiomEnabled` value and generated `prompt` in `missionRequest`.

TraceGrid's `localMissionInput()` hardcodes `missionRequest.axiomEnabled: true` and omits `missionRequest.prompt`. A controlled native submission verified that the server first validated the generated prompt, then saved a canonical request without it. Turning the optional generator off still produced `axiomEnabled: true` in that request.

The prompt is **not entirely lost**: it remains in `StoredRun.mission.intake.prompt`. The interactive conductor passes the full mission to model clients as `missionConstraints`. Thus the evidence establishes contradictory representations, not that models can never see the prompt.

The optional intake prompt is also separate from the mandatory AxiomForge definitions for selected sub-agents. Turning off the optional generator is not intended to remove that execution prerequisite.

Recommended correction: normalize and preserve the optional setting/artifact consistently in the qualified mission request while retaining the locked Conductor foundation and mission-specific agent definitions. Review the different intake-prompt and wire-prompt length bounds when doing this.

## Other functional differences

| Area | StratSight | TraceGrid | Practical implication |
| --- | --- | --- | --- |
| Source review | Produces source summary and five-point cues. | Also proposes name, description, dates, focus, keywords, source scope and time zone. | TraceGrid has more fields and ownership transitions to preserve. This is an extension, not a direct port of the source-review flow. |
| Immediate cues | `draftDescriptors()` provides local provisional cues before AI review. | Ordinary prose primarily waits for the remote cue operation; explicit detail fields update locally. | TraceGrid gives less immediate feedback and depends more on the cognitive queue. |
| Request composition | User messages, draft and explicit details. | Also includes human-authored description and keywords; sending the first chat request can put the same text into description and messages. | Request text can be duplicated and consume the 16,000-character bound earlier. |
| Direct-entry purpose | An explicit source-material versus mission-request choice. | Reference text/supporting material are source context; the request composer supplies intent. | Pasting an objective into the reference area alone does not establish a user objective. |
| Clear conversation | Clears messages, draft and explicit details. | Clears messages and draft, retaining explicit details and description. | The same-looking reset does not clear the same request state. |
| Qualification storage | Signed receipt expires after 30 minutes; background review cache is bounded and temporary. | Durable operations keyed by owner, operation and input digest; unchanged completed operations can be reused. | TraceGrid has stronger durable recovery but more receipt/state coupling. |
| Preparation prerequisites | Initial qualification calls its own AI path. | Administrator authentication, runtime journal, a1, foundation, effective configuration and mandatory learning precede generation. | Database, learning, or concurrent a1 work can block preparation before the model is called. |
| Execution entry | Signed bridge submission to TraceGrid; bounded server-side pipeline, at most three independent tasks. | Native durable workflow, normally up to eight planned tasks, advanced one step per explicit POST. | These are distinct execution paths behind similar intake goals. |
| Continued execution | Client polls the submitted bridge run; polling does not resume stopped work. | Browser `MissionConsole.drive()` issues successive advance commands while open. | Native missions are not background scheduled jobs. Reopening can require Continue mission. |
| Mission controls | Intake/display client of the TraceGrid conductor. | Owns active workspace, revisions, history, cancellation, reconciliation, exact-task approval and replan controls. | These standalone controls should remain while intake behavior is aligned. |
| File extraction | PDF, DOCX, PPTX, TXT, MD, CSV with bounded extraction. | Same supported formats, 10 MB upload and 60,000-character readable-text bound. | File-format parity is substantially closer than URL retrieval or launch behavior. |

## Live execution status, separate from the intake defects

Read-only requests to workspace, registry, mission list and all five saved mission views returned HTTP 200. At 03:15 UTC:

- Workspace revision 2, no active mission.
- Runtime revision 183, 10 connections, 77 tools, zero permanent grants.
- Capability response: `ready: true`, no reported blockers.
- Provider execution verification: false.
- Latest listed saved mission: `conductor_7263ef47-ffd9-4b6b-babe-a82923dca388`, blocked at `define-agents`, zero collected records, no reviewed result.
- Its saved blocker: `AxiomForge’s agent API is not available. Restore its standalone app and authenticated agent route before generating specifications.`

The other saved runs stopped at planning or earlier AxiomForge authentication/HTTP 404 failures. All five had zero collected records and no reviewed result.

The capability GET calls `clients.blockers()` but does not perform the authenticated endpoint preflight performed at native execution start. Consequently, `ready: true` is configuration eligibility, not proof of current provider or AxiomForge health. The saved AxiomForge errors are historical receipts; this audit did not call paid generation, rediscover/restart the sibling Preview, or establish its current endpoint health.

StratSight ultimately submits to TraceGrid. Better intake behavior alone does not establish a working end-to-end mission in either app. Restoring intake parity and establishing live execution prerequisites are separate work items.

## Verification and recommended implementation order

Verification used the actual TraceGrid qualification, source-prefill, input-conversion, intake-handler, native-submission, durable-store, and learning functions with controlled dependencies and in-memory journals. The browser checks used the running Preview with intercepted mutation responses. Live checks were limited to saved state and GET endpoints. There were no live model calls, provider invocations, new mission starts, operational record writes, credential changes, publications, or deployments.

The prior 209-test/build baseline did not establish this parity: its controlled URL response bypassed real retrieval prerequisites, and its intake browser scenario did not follow Run mission through these readiness transitions. Passing those checks did not prove the live workflow.

Implement in this order:

1. Restore the direct public-source path and verify normal public HTML/document intake before governed recovery.
2. Unify launch readiness and make the primary action review the final draft, then submit only when valid.
3. Preserve one reviewed representation of human intent, adopted scope, conversation and optional prompt through execution.
4. Add explicit recovery for failed preparation while keeping learning, authorization and no-replay guarantees.
5. Separately verify authenticated AxiomForge readiness, then a specifically authorized collection → validation → consolidation → independent-QA mission with durable outcome/history checks.

Audit artifacts retained in the sandbox: `/tmp/tracegrid-intake-comparison-checks.ts`, `/tmp/tracegrid-intake-comparison-checks.json`, `/tmp/tracegrid-intake-comparison-browser.cjs`, `/tmp/tracegrid-intake-comparison-browser.json`, `/tmp/tracegrid-intake-comparison-live.json`, and `/tmp/tracegrid-intake-ready-but-blocked.png`. They are controlled diagnostic artifacts, not operational mission results.
