# Required human plan review — 2026-09-25

TraceGrid now stops between the Mission Conductor's proposal review and agent tasking. The signed-in mission owner must explicitly accept the exact reviewed version. Discussion, refreshes, automatic continuation, machine signatures and stale commands cannot substitute for that acceptance.

## Behavior

1. Native submission persists the request, sources, features and deliverable without generating a definition or calling a collection provider.
2. The Conductor applies its pinned foundation. The Planning Agent is the first specialist configured and drafts from the intake, authorized catalog and scoped prior lessons. Planning uses saved context; it no longer retrieves live command/country pages before acceptance.
3. The Conductor adopts the planner's proposal subject to its existing factual-basis rules, retains eligible in-scope collectors, and records analytic and extraction assignments. Requested images, visual evidence, video, audio and code retain Artifact Extraction even when an earlier mission did not need it. Deliverable specifics and the Images focus also participate in that requirement.
4. The run remains `planning`, with a pending review stage and no mission blockers merely for waiting. Collection (`/planner`) displays proposed tasks, tools, sources, gaps and analytic/extraction assignments. All other Collection panels remain present.
5. Version-bound `discuss-plan` requests go through the Conductor and mandatory learning. Valid in-scope changes replace the proposal and increment its revision. Outside-scope changes are declined in the conversation without replacing the plan. An ordinary declined change is not recorded as a failed methodology that would prevent later discussion. Chat saying “approve” never accepts.
6. `accept-plan` requires the existing signed-in owner, an explicit `accepted: true`, and the current revision/digest. Acceptance records the owner, timestamp and reviewed snapshot. The UI then drives the existing execution workflow.
7. Per-agent definitions, collection, exact-task approval, validation, analysis/extraction, QA consolidation/packaging and Conductor reporting remain required. Extraction reports reach QA with the other reports. Completion now also checks the persisted successful Conductor package-acceptance receipt.

## Durable boundaries

The review digest binds the proposal, analytic assignments, intake boundary and proposed tool connection/schema/effect bindings. Changes to the plan, scope, tool revision or required agent invalidate stale acceptance. Chat and acceptance acquire mutually exclusive journal reservations. Reused command IDs are bound to their original payloads and cannot repeat generation or accept a different revision.

Before acceptance, only the Conductor and Planning Agent may be prepared. Store guards reject collector assignments and task creation; runtime task loading rejects dispatch and automatic tool grants. Checkpoint writes cannot forge an acceptance receipt, and accepted review snapshots are immutable while execution develops its separate working task list. Current provider-scope denial is checked at task loading, including revocation after the plan was accepted.

A saved idle proposal does not expire into an indeterminate outcome. Genuine uncertain model/provider outcomes retain their existing protections. The previous verified pre-dispatch planning recovery still reuses its saved draft, but now reaches human review rather than agent tasking.

Signed `/api/conductor` submissions share the checkpointed planning path and stop at human review. Their current wire contract has no verified human-owner binding or acceptance action. They therefore cannot execute by treating the application signature as a person's approval; execution requires an authenticated owner-bound native mission. The obsolete synchronous signed execution path was removed.

## Incoming changes and restart reconciliation

Work began on `3e82e3c`. During a sandbox restart, the linked checkout advanced to `ee24c8851c2fe472c46960bfa0a967b35dacb12e` (merged PR #38), which also introduced plan chat. The incoming chat implementation was consolidated into the version-bound review flow and its replacement Collection component. Its saved `planChat` / pending-review shape remains readable without writes; the first explicit owner action adopts it into the current review record.

The incoming provider catalog, ScrapeCreators direct binding, social/research skills, source-scope skill display and associated tests were preserved. A subsequent restart advanced to `b0a7fae`, adding table metadata and its data-context entry; those additions were preserved too. No historical mission was modified during reconciliation.

## Verification

- **129 focused and regression tests passed, zero failures.** Seventeen tests cover review behavior and the configured workflow replay; 112 cover Conductor, lifecycle, validation handoffs, runtime, mandatory learning, direct providers and skills.
- **Six controlled accepted workflows** completed: four included analysis, two included extraction, two packaged the requested deliverable, and all six required Conductor package review. These use controlled models/providers, not live paid services.
- Tests cover owner/worker isolation, explicit acceptance, stale versions and digests, changed input bindings, concurrent discussion/acceptance, command replay, current tool authorization, outside-scope proposals, preserved plans after declines, direct task/grant/dispatch attempts, forged checkpoint acceptance, legacy saved proposals, idle review persistence and provider revocation after acceptance.
- Later gates remain tested: unknown-effect tasks wait for exact arguments to be approved; failed validation/QA cannot complete; a Conductor rejection prevents completion after otherwise successful collection and QA.
- Chromium checked the real Collection UI with intercepted mission/runtime fixtures at 1440×1000 and 390×844. Proposed tasks and gaps were visible; the existing Information Conduit Map remained present. In-scope chat produced version 2, outside-scope chat retained that version, and no `advance` request occurred until the explicit acceptance click. Mobile document width remained 390px. Zero browser errors and zero live mission writes occurred.
- Scoped ESLint and whitespace checks passed.
- Full-project TypeScript still reports **33 diagnostics**. The incoming `ee24c88` comparison checkout reported 45. No diagnostics remain in the new review/store/UI/fixture modules. This is not a clean production-build claim.

No live mission was started, resumed, accepted, closed or otherwise changed. No paid model generation, provider collection, credential change, publication or deployment was performed. Existing unrelated execution limitations remain outside this plan-review change; passing controlled workflows is not proof that every live provider or requested scope can complete.
