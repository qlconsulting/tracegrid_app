# Per-mission Axiom Forge agent specifications

## Owner-approved amendment — 2026-09-30

Quintin explicitly requested amending the mandated Mission Conductor rule while maintaining the current default: every mission must prompt for standard configuration or a manual Axiom Forge Agent Specification process. He specified that specialists inherit the human selections except **Primary Objective**, **Deliverable Specifics**, and all of **Capabilities**; generated outputs offer **Accept agent specifications** or **Start over**; acceptance returns to the next mission checkpoint; each agent's outputs are available in an Agents side panel.

This written request authorizes the scoped implementation, tests and corresponding governance/hash updates. It does not authorize changing permanent foundation documents, the Axiom Forge generation algorithm, optimizer formula, provider permissions, collection-plan acceptance, source validation or unrelated governance.

## Rules

1. Every newly created mission pauses before Conductor preparation. Standard is the selected UI default, but requires an explicit owner action. Reads, polling, generic advance, automatic page mounting and programmatic submission cannot choose on the owner's behalf. Existing missions already underway retain their saved behavior.
2. Standard applies the existing pinned Conductor foundation and existing specialist-generation path.
3. Manual begins with Agent Identity, followed by Mission, Capabilities, Reasoning, Collaboration, Doctrine, and input review. It uses the original Axiom Forge field choices, required fields and organic final-agent generator. Mission Purpose retains the accepted intake mission. All other selections are made/reviewed by the human.
4. Manual configuration is mission-specific. It does not modify the permanent foundation, global agent defaults, provider connections or credentials. The server continues to apply the verified methodology and execution safeguards.
5. Generation requires an owner-bound durable reservation, complete validated inputs, a matching input digest and a bounded execution lease. Manual generation, specialist tailoring and agent execution carry the deferred learning receipt and do not read Success or Failure tables. Learning for all agents runs only after the mission ends. Duplicate commands do not regenerate. Active or uncertain work cannot be restarted. Confirmed failures may return to the beginning; failure history is retained.
6. Generated outputs are immutable. Acceptance submits only the current output digest and explicit acceptance, never replacement artifact text. Acceptance applies the saved outputs to a1 and advances exactly to planning context. It does not accept the collection plan or begin collection.
7. Start over discards the candidate, retains the attempt history, restores step one and the accepted mission prefill. Old candidate digests cannot be accepted after restart. Applied specifications cannot be edited or restarted in place.
8. For each selected specialist, the Conductor generates a strict patch containing only `primaryObjective`, `deliverableSpecifics`, and `capabilities`. The server rebuilds its inputs from the accepted human template and that patch. Identity, all remaining Mission fields (including deliverable format), Reasoning, Collaboration, Doctrine and remaining state are copied exactly. The assigned runtime identity, responsibilities and permitted tool scope remain distinct from the inherited descriptive profile.
9. Every specialist retains its applied configuration and generated system prompt, doctrine and specification in the mission. Runtime application verifies inherited selections and parent digests. The accepted Conductor artifacts and already-applied agent outputs cannot be replaced through progress updates.
10. Mission owners can read their saved generated outputs in the Agents side panel, including non-administrator owners. This explicit display does not expose private foundation bodies, credentials, provider account information or general administrator diagnostics. Standard Conductor output remains a public receipt referring to its protected foundation.
11. Later owner-directed plan changes retain existing authority. Frozen human selections remain recorded as accepted; specialist task-specific fields can be prepared for the revised requirements through the existing planning workflow. No frozen output is silently edited.

12. After separate collection-plan acceptance, approved idle steps are scheduled independently of the browser. Navigation, unmounting, reload and status GET do not execute, pause, cancel or reset work. An explicit owner cancellation stops new steps; known failures, uncertain operations and required authorization still retain their real state.
13. The initial group includes every selected collector, signal monitor and entity-discovery/research agent necessary for this mission. All are prepared first, then each receives its first collection assignment before repeat searches or discovered-source work. Receiving-agent preparation may overlap actual authorized collection. A failed receiver generation is saved, never silently regenerated. Applied manual inheritance remains exact.
14. Validation, artifact extraction, individual quality reviews and final Conductor review use saved bounded steps. Manual specialist tailoring is saved before its separate generation call. These checkpoints preserve evidence and review identities without loosening completion criteria or replaying unknown operations.
15. User-facing plans are concise and conceptual, including in the normal administrator mission view. Exact internal assignments, tool bindings, grants and approval digests remain authoritative. Mission questions use a separate owner-bound reservation and complete intake accounting; they can explain saved progress but cannot accept, change, cancel or advance a mission.
16. Background requests use a body-bound, short-lived server signature scoped to this app. Every step requires the saved accepted owner, a current enabled directory identity and the original workspace. A scheduled production check can recover an idle missed handoff. Missing execution configuration leaves work queued before any claim and allows later scheduling once configuration is available. Active or uncertain reservations are never cleared by that check. No browser session or credential is stored in the run.

## Approval ledger

**2026-10-03 — Quintin, no learning reads during execution:** “Again, no mission should be reading any tables during execution so remove that with my approval”, written about the resume path that still read the Success and Failure tables. Removed from `lib/tracegrid/conductor/interactive.ts`: in `cognitive()`, the two `store.conductorLearning` reads that built a planner-definition revision (`reviewedDefinitionRevision`) and a planning revision (`reviewedPlanningRevision`) when a mission without a learning policy was prepared or resumed. Removed from `lib/tracegrid/runtime/durable-store.ts`: the `conductorLearning` store method, the only machine-caller read of an agent's learning tables. A resumed mission now gets the same deferred learning receipt as every other run. `tests/tracegrid-no-execution-learning-reads.test.ts` fails if any execution-path module reads the learning tables; only the post-mission learning review and the administrator learning-table view may. Specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint.

**2026-10-03 — Quintin, only the mission at hand:** “The only mission that should be contemplated during an execution is the one at hand not others,” and “Approve the full change (Recommended)” for this exact change. GRIDLOCK routes a mission on its own intake only, with no workspace history. Conductor planning in `lib/tracegrid/conductor/interactive.ts` no longer reads earlier missions' repository rows or outcomes, so the planner draft, the plan, analytic-agent selection and planner-draft adoption use only the current mission. The agent instruction about prior mission repository rows is removed from `lib/tracegrid/conductor/clients.ts`. Finished missions are still recorded in the mission repository. Specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint.

**2026-10-03 — Quintin, Cloudflare fetch redirect mode:** “Approve (Recommended)”, for this exact change: replace `redirect: 'error'` with `redirect: 'manual'` in `lib/tracegrid/conductor/runner-runtime.ts`, with redirects treated as failures. Cloudflare Workers reject `redirect: 'error'`, so every signed mission hand-off failed before it was sent. With `manual` a redirect comes back unfollowed and the hand-off still requires HTTP 202, so the signed request never reaches another host. The runner signature and its context, the mission worker route, specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint.

**2026-10-03 — Quintin, Cloudflare minute scheduling:** “Approve A to G (Recommended)”, after the Netlify log check showed every recent mission-scheduler run failing and the Teable budget drain never deployed. The minute mission sweep and the Teable budget drain now run from a Cloudflare Cron Trigger in `workers/cloudflare-worker.ts`, which signs both hand-offs with the Worker's own `TEABLE_APP_TOKEN` through `lib/tracegrid/conductor/scheduled-handoffs.ts` and passes them to the app inside the Worker. `netlify/functions/mission-scheduler.mjs` is retired and replaced in this list by those two files. The runner signature and its context, the mission worker route, specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the combined fingerprint.

**2026-10-02 — Quintin, merge of the open pull requests and Cloudflare hosting:** “Commit, merge and push all open pull requests and fix any issues that manifest during this process.” Hosting left Netlify: root `netlify.toml` was deleted, and `scripts/build-mission-worker.mjs` now runs from `build:next` before the Next.js compile. `netlify.toml` is no longer a governed file. Specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation, and the optimizer formula are unchanged. This entry records the combined fingerprint.

**2026-10-02 — Quintin, NoCodeBackend journal and API calls:** “Nocodebackend should be used not teable for those requests.” “Teable should only be the operational intelligence layer all storage, with the exception of learning, should take place in no code.” “All API calls should also go through nocodebackend.” “You have my approval to merge.” The shared conductor model client and mission-question client record each call in NoCodeBackend before it is sent, and the registry view waits eight seconds before rereading when journal storage is unavailable. Specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint of that wiring.

**2026-10-02 — Quintin, tool exhaustion and mission continuity:** “You have my approval to refine governed logic if needed.” and “Also, we need to create a governed tool ehaustion rule which does not need to be in the UI for the user and should run in the background. I dont want the system to stop if a tool call is not working due to APIs or some other problem. Given a tool that has been deemed applicable for the mission is not able to be called on that run the system should just use another tool able to accoplish the mission and only report the intelligence unable to be collected if no tool meeting the task executiion requirement is accessible.” A task whose tool cannot be called moves to another accessible tool that can perform it, bounded by the existing approval, containment, source-scope and split-ops limits. Intelligence is reported as not collected only when no such tool remains, and an uncertain call is not repeated. A specification the generator cannot finish is built from the agent contract. A source that fails validation is excluded. Analysis and consolidation failures are recorded gaps. QA or conductor objections finish the mission as conditional with those objections disclosed. The production conductor checks whether this runtime can resolve a tool’s credential before assigning it. Collection-plan acceptance, the locked foundation, manual inheritance and the completion criteria for a fully reviewed result are unchanged. This entry records the fingerprint of that wiring.

**2026-10-01 — Quintin, mission-specific agent details (request paraphrased):** make each agent in Agents clickable and show agent specification, behavioral doctrine, system prompt, RAG and current mission tasks; keep all headings with blank contents when no mission is active; update them accurately during a mission, reset afterward, and retain the appropriate saved configuration when reviewing past missions. The scoped implementation adds an owner-checked, read-only detail endpoint, RAG receipts captured with mission cognitive reservations, live panel refresh, explicit historical selection and blank/unassigned/error states. Legacy missions without a RAG receipt report its absence instead of substituting mutable defaults. Standard Conductor foundation bodies remain private; its pinned RAG version is represented by a public reference. Browsing does not choose configuration, advance work, invoke providers, change assignments or reset saved missions. This request covers the corresponding tests, CODEOWNERS, CI and shared fingerprints; foundation documents, manual inheritance, learning timing and execution authorization remain unchanged.

**2026-10-01 — Quintin, intake reliability and the seven intake delays:** “Also, fix all 7 of the changes you listed previosuly to potentialy fix this and otehr issues. You have my approval to do what is necessary.” For this lock, `scripts/build-mission-worker.mjs` also builds the signed `intake-step-background` function from `workers/intake-step.ts`, and `netlify.toml` gives that function the mission worker's bundler and included files. The mission worker, its signature context, the scheduler and every specification, plan and execution rule are unchanged. The intake wiring and its behavior are recorded in `docs/governance/intake-ingestion-lock.md`.

**2026-09-30 — Quintin, learning moves after mission completion:** “Now, refine the code to make all learning take place post mission completion to further speed up the process and remove inhibitors to mission execution. Each mission run will end with learning for all agents.” and “Ensure any governing logic surrounding this is edited to reflect also”. Manual specification, specialist tailoring, assignment, tool execution and every later stage use the deferred receipt; no stage pauses for learning. After the mission ends, its pending outcomes are saved and learning runs for all agents. Missions finished by the signed background runner learn inside the runner after their final saved step, so no mission stage, page visit or status refresh waits on it. For Cancel, Conclude and Reconcile the review is claimed before the reply and does its work after the reply is sent, so learning never delays those buttons. The runner also advances missions that still carry the earlier learning pause, so their next step releases it. The Mission Console keeps refreshing while learning runs, says when it has finished, and offers Retry learning when it has not. This entry records the fingerprint of that combined wiring.

**2026-09-30 — Quintin, concise plans and continuous execution (request paraphrased):** greatly abbreviate the plan while retaining its information and intent; omit tool identities; start the collection group after acceptance while downstream agents prepare; let approved missions continue when changing pages or refreshing status, without Continue Mission; allow questions during execution; prioritize continuity, speed and accuracy. Quintin further clarified that the initial group includes all collectors, signal monitors and entity-discovery agents assessed as necessary. This authorizes the scoped presentation, scheduling, saved-step, owner/workspace-bound worker, conversation, deployment-wiring and verification changes below, plus matching shared locks and fingerprints. The production schedule runs only after deployment; local artifact and controlled tests are not claims of a deployed completed mission. No login/OAuth implementation, credential replacement, provider activation, foundation rewrite, optimizer change or publication is part of this amendment.

**2026-09-30 — Quintin, learning stays off until after agent execution:** manual specification, specialist tailoring, assignment and tool execution use the deferred receipt. After the assigned agents have executed, the mission saves pending outcomes and the full review includes them. This entry records the fingerprint of that combined wiring.

## Implementation

- `lib/tracegrid/conductor/specification-contract.ts`
- `lib/tracegrid/conductor/specification-policy.ts`
- `lib/tracegrid/conductor/specification-store.ts`
- `lib/tracegrid/conductor/specification-service.ts`
- `lib/tracegrid/conductor/contracts.ts`
- `lib/tracegrid/conductor/store.ts`
- `lib/tracegrid/conductor/interactive.ts`
- `lib/tracegrid/conductor/clients.ts`
- `lib/tracegrid/conductor/local-handler.ts`
- `lib/tracegrid/runtime/customer-view.ts`
- `components/tracegrid/ConductorConfiguration.tsx`
- `components/tracegrid/SpecificationOutputs.tsx`
- `components/tracegrid/AgentSpecificationPanel.tsx`
- `components/tracegrid/runtime-state.tsx`
- `lib/tracegrid/agent-mission-details.ts`
- `lib/tracegrid/agent-mission-details.types.ts`
- `lib/tracegrid/mission-agent-knowledge.ts`
- `app/api/agent-mission-details/route.ts`
- `components/tracegrid/MissionConsole.tsx`
- `components/tracegrid/pages/AgentOpsCenter.jsx`
- `lib/tracegrid/conductor/collection-pipeline.ts`
- `lib/tracegrid/conductor/definition-recovery.ts`
- `lib/tracegrid/conductor/plan-review-store.ts`
- `lib/tracegrid/conductor/source-handoff.ts`
- `lib/tracegrid/conductor/plan-brief.ts`
- `lib/tracegrid/conductor/background-runner.ts`
- `lib/tracegrid/conductor/runner-auth.ts`
- `lib/tracegrid/conductor/runner-runtime.ts`
- `lib/tracegrid/conductor/question-store.ts`
- `lib/tracegrid/conductor/question-client.ts`
- `lib/tracegrid/conductor/scope.ts`
- `app/api/missions/route.ts`
- `app/api/missions/worker.json/route.ts`
- `components/tracegrid/CollectionPlanReview.tsx`
- `components/tracegrid/MissionQuestions.tsx`
- `workers/mission-step.ts`
- `lib/tracegrid/conductor/scheduled-handoffs.ts`
- `workers/cloudflare-worker.ts`
- `scripts/build-mission-worker.mjs`

The owner fingerprint test and behavioral suite protect this amendment. The separate native-intake fingerprint records the shared Conductor wiring change. All prior locks remain active.
