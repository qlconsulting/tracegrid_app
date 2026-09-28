# Standalone TraceGrid missions

TraceGrid initiates missions directly. The Mission Conductor uses its four [locked foundation documents](governance/mission-conductor/README.md). AxiomForge supplies each selected sub-agent’s mission-specific system, doctrine and specification through its own agent API.

## Prepare a mission reference

TraceGrid supports three supplemental reference types in Mission Conductor: pasted text, a PDF/DOCX/PPTX/TXT/MD/CSV upload, or a public HTTPS URL. Document text is extracted with a 60,000-character bound. URL intake validates the original address, DNS answers and each redirect before reserving an authorized provider task.

Public URL recovery runs through the signed-in `POST /api/intake` route as `operation: "source-url"`, and its records carry the `tracegrid-conductor-v1` version tag. It tries an existing enabled, read-effect rtrvr contract first and uses an existing Notte contract only after rtrvr is unavailable or returns a confirmed failure. Notte is also the reader for a proxy or a page that is hard to navigate. The request is durably reserved with its caller, raw-body digest and request ID. Each provider can run once, with a 30-second invocation limit and a 90-second total bound. A confirmed result contains actual readable page text and exact requested/resolved URL provenance; it is preparatory source material and does not create mission evidence, validate findings or pass QA. Uncertainty remains `indeterminate` and is never retried automatically.

Before a mission starts, the guided intake can ground an explicit objective and at least three of Who, What, When, Where and Why. Each accepted cue keeps an exact quote and origin. Missing or vague details remain clarification requests. Optional AxiomForge prompt generation returns a supplemental master prompt, task prompt and rubric; it does not grant tools or replace the locked Mission Conductor foundation. Changing mission scope, references, features or skills invalidates the saved preparation receipt.

## Request workspace and automatic suggestions

The grounded-request panel uses a request-workspace layout in TraceGrid’s existing colors: source context, conversation, a five-point Who/What/When/Where/Why spectrum, editable details, readiness, and optional AxiomForge artifacts. The other Mission Intake controls remain available.

Pasted text, extracted uploads, public URL results, and edits to supporting material automatically enter a debounced source review. URL input starts governed retrieval only after a complete HTTPS address has settled. Failed or unavailable retrieval is shown explicitly; no text or successful provider outcome is invented. An uncertain retrieval reuses its saved request ID when checked again.

`POST /api/intake` supports `source-review` and `cues` in addition to explicit `review` and `prompt`. Source review and cue previews use the existing Conductor, locked governance, mandatory isolated learning, and journal. They never create a mission-readiness receipt. A saved source review is keyed to the source fingerprint and reused without another generation. `GET /api/intake?requestId=…` reads an owned operation without dispatch; uncertain operations are not replayed by giving them a new ID.

Source suggestions can fill an otherwise empty mission name, proposed description, collection focus, keywords, source categories, literal coverage dates, and an explicitly stated time zone. Each suggestion retains a supporting quote. Priority, confidence, requested analytical outputs, language, skills, and tool permissions remain human choices. Date suggestions need valid literal ISO dates in the source; retrieval timestamps never supply event dates. A proposed description does not count as the user’s objective until explicitly adopted, edited, or replaced by their request.

The spectrum shows each cue’s origin and supporting excerpt. Tapping a point opens its editor. Explicit edits and deliberate clears remain authoritative across later reviews and source replacements. Other edited form fields retain human ownership, including an explicit choice to leave a field empty. Late responses merge into the current draft; changed-source results and stale qualification/prompt results are discarded. Replacing a source clears its old machine-filled values while preserving human work. Editing extracted supporting text removes the old file/URL provenance from that edited draft.

Every meaningful change invalidates the qualification and prompt. Readiness still requires explicit human direction plus three grounded descriptors, with exact quotations checked server-side. Native execution takes its objective from the server’s qualified request and includes the user conversation and direct descriptor edits. Source review alone never starts collection or establishes verified intelligence.

Verification includes regression tests for source grounding, human ownership, deliberate blanks, uncertain-operation idempotency, caller isolation, learning prerequisites and stale receipts. Browser checks use controlled intake responses for text, URL, upload and supporting-material paths, delayed responses, prompt controls, saved-draft reload and mobile layout. Those checks do not demonstrate live provider retrieval or live AI generation.

## Run a mission

The Missions screen preserves the mission objective, focus, dates, time zone, target confidence, requested outputs, supporting material and selected agent skills. **Run mission** creates a durable execution record. **Generate plan only** remains a separate Teable-credit operation and never reports intelligence collection as completed.

The Planning Agent is the first specialist configured. It proposes a plan from the intake, the eligible agent/tool catalog and scoped prior lessons. The Mission Conductor reviews that proposal and retains every eligible in-scope collector. It records analytic and Artifact Extraction assignments before presenting the plan. No collector task, mission tool grant, provider evidence or live planning-page retrieval is created during proposal development. Mission assignments begin only after explicit owner acceptance; disabled permissions, stale schemas and changed connections remain blocking conditions.

The execution sequence is:

1. Record the submitted request, source scope, features and deliverable without tasking collectors.
2. Apply the pinned Conductor foundation, configure the Planning Agent, and save its draft in separate bounded steps.
3. Have the Conductor review the draft and publish the proposed tasks, sources, gaps, analytic work and artifact extraction assignments.
4. Stop at **Planning · waiting for human plan review**. The owner discusses changes on **Collection**. In-scope revisions replace the proposal and increment its version; outside-scope changes are declined and leave it intact. Chat never approves a plan.
5. Only the signed-in mission owner can click **Accept plan and begin execution**. Acceptance binds the exact version, intake boundary, tasks, specialist assignments and tool revisions. A stale tab, changed tool or concurrent discussion cannot approve a different plan.
6. Assign agents and narrow mission tool grants, generate per-agent definitions, and prepare collection tasks. A task on a tool GRIDLOCK routed for the run executes without a further approval, whatever its effect. Mission tool containment still refuses automations and outbound actions. A write or credit-spending/unknown-effect task on a tool GRIDLOCK did not route still needs separate exact-task approval.
7. Collect, validate, analyze and extract original-source artifacts. QA consolidates, reviews and packages the deliverable. Completion requires both passing QA and the Mission Conductor's recorded acceptance of that package.

Every cognitive and provider operation still reviews mandatory Success and Failure learning. A separately authorized specification attempt after a historical HTTP 404 can use a revised procedure only after the new nonbillable endpoint check passes. A POST response of HTTP 404 does not prove that nothing was dispatched and never authorizes replay of an interrupted operation. That revision names the related failed method keys. Other failed methods retain their existing revision requirements.

## Live output and continuation

The console displays persisted stages, selected agents, applied definitions, cognitive reports and each collected result as it becomes available. Draft consolidation is visible before QA and is labeled incomplete. Final intelligence includes its citations, coverage gaps, evidence identifiers and review status. The complete saved record can be downloaded as JSON.

Each explicit `advance` POST to `/api/missions` advances one bounded step, and the browser stops automatically at human plan review. Waiting for acceptance has no execution lease to expire. The Collection review, discussion and acceptance record survive refreshes. After acceptance, keeping the execution console open drives subsequent steps. Closing it does not create a background scheduler: the current request may finish, and completed work remains saved. Reopening the mission loads its state; **Continue mission** advances an idle checkpoint. GET/status requests and duplicate command IDs never execute or retry work. Expired active steps are indeterminate and require reconciliation.

**Revise collection plan** is an explicit owner action for a settled planning blocker before any provider task or invocation exists. It preserves the applied Conductor definition, previous diagnostics and revision history. The action only prepares the next planning step; it does not execute generation or collection itself. Repeated command IDs are read-only, and interrupted or indeterminate work cannot be reopened through it.

A plan with proposed tasks must leave its hard-blocker list empty. Normal approval requirements, unused-tool limitations and source-access caveats belong in coverage gaps. Those caveats remain available to validation and QA.

The native workflow currently supports up to eight independent collection tasks. Dependent browser sessions, long-running jobs and Dark Web collection remain outside this workflow. It blocks unsupported scope instead of substituting a plan or connectivity result.

## Cancel a current mission

**Cancel mission** is visible beside the mission execution controls and on the Collection plan-review screen. Opening Mission Conductor while a workspace is active shows that run directly. The confirmation offers **Keep mission** and **Confirm cancellation**, and names the affected mission.

The owner may cancel during planning, plan review, exact-task approval or active execution. If no work is outstanding, the same durable commit records **Cancelled**, preserves the mission archive and evidence, cancels queued tasks and releases the workspace. If a step is active, the server saves the owner's cancellation intent and displays **Cancellation requested**. No new execution step, plan acceptance, discussion, recovery or task approval can start. The active step may finish and persist its outcome; the checkpoint then finalizes cancellation. This request survives refreshes and process reconstruction. It does not abort or undo an external action already dispatched.

Unknown provider/model outcomes, failed persistence and expired unfinished leases continue to retain the workspace. Once the existing reconciliation guards prove that an expired operation is settled, **Reconcile settled records and cancel** completes the saved request without replay. Status GETs remain read-only. Already-ended missions keep their original outcomes. Cancellation is enforced by the existing signed-in owner and same-origin checks; another administrator cannot cancel an unowned run.

## Task approval and completion

Write and unknown-effect tools pause before dispatch. The approval screen shows the exact task, tool and arguments. Approval is tied to the mission, agent, task, connection revision, schema and argument digest. An approval command does not itself dispatch the task. Changed arguments or permission changes invalidate execution.

Completion requires actual successful invocation-backed evidence, validated source coverage, nonempty requested output sections, applied definitions for all selected agents, passed independent QA, the Conductor's recorded acceptance of the package, and `reviewedAt`. The browser applies its own completion check before showing a completion notification. A plan, empty provider output, account metadata, failed QA or missing result cannot qualify.

## AxiomForge connection

`AXIOMFORGE_URL` identifies the configured AxiomForge app. In Preview, TraceGrid resolves the current authorized AxiomForge Preview address instead of retaining an expired sandbox hostname. Production requires a suitable published HTTPS address. No automatic alternate host or provider fallback occurs after a generation attempt.

`AXIOM_FORGE_API_KEY` is an app-granted secret. TraceGrid reads it from its server environment and calls AxiomForge’s dedicated `/api/agents/specifications` endpoint. The credential is attached through the destination-bound transport constructor as an Authorization Bearer header and redacted from returned artifacts. It is never added to model prompts, browser responses or logs. AxiomForge verifies its SHA-256 digest against `AXIOMFORGE_TRACEGRID_KEY_SHA256` with a constant-time comparison; the receiver does not need the raw key. Teable-credit model credentials remain separate, and AxiomForge’s existing browser workflow retains its own endpoint.

The authenticated GET is nonbillable. Live verification rejected missing and incorrect keys with 401 and accepted the granted key with 200 and `ready: true`. The machine endpoint accepts only final agent-specification POST requests and currently bounds the request body to 64 KiB.

An explicit execution step performs a nonbillable agent-endpoint check before generation. Configuration/status inspection does not start a mission or invoke the remote app. If a newly granted key is absent from the running Preview environment, the mission reports that prerequisite rather than attempting generation without it. The managed environment must refresh to load the binding.

## Storage and authority

`GET /api/missions` lists the authenticated administrator’s missions and current registry prerequisites. `GET /api/missions?runId=...` reads one owned mission. POST accepts `start`, `advance`, version-bound `discuss-plan` and explicit `accept-plan`, pre-collection recovery `replan`, exact-task `approve`, owner `cancel`, and guarded `reconcile`/`conclude`. Browser mutations require same-origin validation and the existing administrator identity. Every mission caller is a signed-in TraceGrid account, and each mission stays owned by the account that started it.

The existing journal stores input, checkpoint state, command reservations, mission tool grants, diagnostics, evidence and results. Existing per-agent Success and Failure tables retain learning. No new operational or learning tables are required.
