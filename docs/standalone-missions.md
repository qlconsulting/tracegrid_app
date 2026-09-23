# Standalone TraceGrid missions

TraceGrid initiates missions directly. StratSight is an optional intake/display client. AxiomForge supplies each selected agent’s system, doctrine and specification through its own agent API; it does not require StratSight.

## Run a mission

The Missions screen preserves the mission objective, focus, dates, time zone, target confidence, requested outputs, supporting material and selected agent skills. **Run mission** creates a durable execution record. **Generate plan only** remains a separate Teable-credit operation and never reports intelligence collection as completed.

The Mission Conductor analyzes the requirements and selects enabled agents and connected, available tools. Permanent agent/tool grants are not prerequisites. Assignments create narrow permissions for that mission. Explicit disabled permissions, unavailable tools, stale connection revisions and changed schemas remain blocking conditions. Mission assignments do not change saved agent defaults or permanent permissions.

The execution sequence is:

1. Check prerequisites and apply the Mission Conductor’s AxiomForge definition.
2. Generate a mission-specific agent and tool plan.
3. Generate and apply separate AxiomForge definitions for every selected specialist, Validation and QA/QC.
4. Prepare validated arguments and execute each independent collection task.
5. Validate actual provider evidence and mission coverage.
6. Consolidate the requested analytical outputs.
7. Obtain independent, recorded QA before reporting completion.

Every cognitive and provider operation still reviews mandatory Success and Failure learning. A recovered HTTP 404 from the old AxiomForge endpoint can be addressed by an explicit revised specification procedure only after the new nonbillable endpoint check passes. That revision names the related failed method keys. Other failed methods retain their existing revision requirements.

## Live output and continuation

The console displays persisted stages, selected agents, applied definitions, cognitive reports and each collected result as it becomes available. Draft consolidation is visible before QA and is labeled incomplete. Final intelligence includes its citations, coverage gaps, evidence identifiers and review status. The complete saved record can be downloaded as JSON.

Each explicit `POST /api/missions` advances one bounded step. Keep the mission page open to drive subsequent steps. Closing it does not create a background scheduler: the current request may finish, and completed work remains saved. Reopening the mission loads its state; **Continue mission** advances an idle checkpoint. GET/status requests and duplicate command IDs never execute or retry work. Expired active steps are indeterminate and require reconciliation.

The native workflow currently supports up to eight independent collection tasks. Dependent browser sessions, long-running jobs and Dark Web collection remain outside this workflow. It blocks unsupported scope instead of substituting a plan or connectivity result.

## Task approval and completion

Write and unknown-effect tools pause before dispatch. The approval screen shows the exact task, tool and arguments. Approval is tied to the mission, agent, task, connection revision, schema and argument digest. An approval command does not itself dispatch the task. Changed arguments or permission changes invalidate execution.

Completion requires actual successful invocation-backed evidence, validated source coverage, nonempty requested output sections, applied definitions for all selected agents, passed independent QA and `reviewedAt`. The browser applies its own completion check before showing a completion notification. A plan, empty provider output, account metadata, failed QA or missing result cannot qualify.

## AxiomForge connection

`AXIOMFORGE_URL` identifies the configured AxiomForge app. In Preview, TraceGrid resolves the current authorized AxiomForge Preview address instead of retaining an expired sandbox hostname. Production requires a suitable published HTTPS address. No automatic alternate host or provider fallback occurs after a generation attempt.

`AXIOM_FORGE_API_KEY` is an app-granted secret. TraceGrid reads it from its server environment, sends it in the AxiomForge Authorization Bearer header and redacts it from returned artifacts. It is never added to model prompts, browser responses or logs. Teable-credit model credentials remain separate.

An explicit execution step performs a nonbillable agent-endpoint check before generation. Configuration/status inspection does not start a mission or invoke the remote app. If a newly granted key is absent from the running Preview environment, the mission reports that prerequisite rather than attempting generation without it. The managed environment must refresh to load the binding.

## Storage and authority

`GET /api/missions` lists the authenticated administrator’s missions and current registry prerequisites. `GET /api/missions?runId=...` reads one owned mission. POST accepts `start`, `advance` and exact-task `approve`. Browser mutations require same-origin validation and the existing administrator identity. Native caller identities are isolated from the signed StratSight caller.

The existing journal stores input, checkpoint state, command reservations, mission tool grants, diagnostics, evidence and results. Existing per-agent Success and Failure tables retain learning. No new operational or learning tables are required. `/api/conductor` retains its signed machine contract and caller isolation.
