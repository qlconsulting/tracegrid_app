# Planning Agent preparation recovery — 2026-09-27

## Diagnosis

The screenshot supplied at `image-20260927-133342.png` shows one preparation stop reflected in two dependent stages, not two newly failed provider requests.

Read-only reconstruction of runtime revision **740** identified mission `conductor_127b2fe4-3ef0-4e81-bc0a-c73c43dc1fa2`, **Ukraine-Russia Escalation and Diplomacy**, created at `2026-09-27T20:31:19.048Z`. Its Conductor foundation succeeded. Its Planning Agent had no cognitive reservation, generated definition, collection task or provider invocation. The sole blocker was:

> Review related failures and save a substantive revision addressing every failure key before running.

The Planning Agent Failure table contained the integrity-validated `conductor:specify` method key `e188f6bab9b86696236e4be21f1b15d9d497a4cda27940843a80ebc34ff74833`, with a recorded timeout in an older mission. That older mission, `conductor_2ce247af-05ee-4bc4-ba4e-bc584eda2968`, remains indeterminate. This investigation did not establish the old provider's final outcome.

The current definition-recovery procedure recognized old standalone API 404/unavailability failures, but not that recorded timeout. Mandatory learning review therefore prevented a new definition from dispatching. The in-process generator also did not accept the mission cancellation signal, allowed a separate 90-second generation timeout, and had no model-discovery timeout, despite the calling mission supplying a shorter signal.

## Repair

- Added a substantive definition-method revision for the exact reviewed planner timeout and existing recognized API-unavailability cases. It does not acknowledge unrelated or new failure keys, clear learning history, override custom administrator methodology, or replay the old uncertain mission.
- Agent definitions now pass the mission signal through model discovery and generation. Discovery is bounded to ten seconds; generation has a 50-second total deadline and a 3,200-token output budget. The prompt requests concise, complete artifacts while retaining scope, approval and handoff requirements.
- Cancellation before generation prevents its dispatch. Cancellation or timeout remains an uncertain result without automatic retry. Token-limited responses are rejected even if their JSON happens to parse. Provider bodies and credentials are not included in surfaced errors.
- Added strict proof for the current preparation checkpoint: only the successful Conductor foundation receipt exists, matching diagnostics are present, the current workspace still owns this mission, the planner has no artifacts or receipt, and there is no collection, active command, accepted plan or final result.
- The explicit existing replan command preserves the saved foundation and planning context for this checkpoint. The customer control reads **Resume mission preparation**. Plain-language notices explain the pause; original diagnostics and revision history remain stored.
- Human plan acceptance still precedes specialist tasking and collection. Reads, polling and page opening perform no generation or recovery work.
- Restored the previously approved owner-lock notice and customer-role documentation removed by the incoming `52f10ce` baseline. Retained its harmless table-list ordering. No locked formula, hash, fingerprint or approval ledger changed.

## Verification

- **426 tests across 47 files passed.** The combined suites cover runtime and learning enforcement, all four governance locks, intake and long-source handling, planning and human acceptance, cancellation, authentication callbacks, session isolation and submission recovery.
- Ten new focused tests cover actual deadline propagation, cancellation during discovery and dispatch, incomplete output, exact historical method integrity, unknown-failure blocking, saved-checkpoint recovery, single generation, command replay, and uncertain-run rejection.
- Two Chromium scenarios using the actual `MissionConsole` passed: desktop resume issues one recovery command and stops at human plan review; mobile uncertain status provides no retry and refreshing performs no work. HTTP responses are controlled fixtures. These are not authenticated production end-to-end runs.
- The exact saved mission was evaluated against the new recovery guard using its original session workspace: eligible, with one matching foundation diagnostic.
- A live isolated call used the actual Planning Agent generator, the saved mission/configuration, and integrity-validated learning records. At `2026-09-27T20:58:23.444Z`, it returned valid system/doctrine/specification artifacts in **29,985 ms**, with lengths **953 / 1,785 / 2,129 characters**. This established the repaired definition path, not a completed collection plan or mission. It created **zero production writes and zero collection calls**.
- Scoped ESLint passed for all 12 changed code/test files; whitespace checks passed. TypeScript reports the same **28 pre-existing diagnostics**, with none in changed files. A clean project-wide typecheck is not claimed.
- The initial broad test process was stopped by the command harness's 60-second allowance. The full rerun finished successfully in approximately 43 seconds. Initial test-fixture assumptions about a nonexistent review status field and unrelated seeded tasks were corrected; the final assertions check the actual acceptance marker and this mission's records.

Temporary diagnostic snapshots and live-model artifacts are kept under `/tmp/tracegrid-planning-*` and `/tmp/tracegrid-definition-*` with private permissions where they contain runtime data. They are not durable evidence or production mission records.

## Release state

This repair is saved in source and **has not been published by this request**. A read-only managed-status check reported successful version **111** before this repair was committed; it is not evidence that the new repair is deployed. After deployment, open the current blocked mission and select **Resume mission preparation**. The button is available only when the saved checkpoint passes the proof above. The older indeterminate mission is not automatically resumed or declared settled.
