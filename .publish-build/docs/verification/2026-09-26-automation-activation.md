# TraceGrid automation activation — 26 September 2026

The owner requested: “Ensure that all automations are activated.” The initial project inventory had one active workflow and no routines. Two additional Teable-compatible maintenance scripts were present in the repository without corresponding workflows. Both have now been registered, tested and activated.

## Active schedules

All times use `America/Los_Angeles`; daily wall-clock schedules retain the local time across daylight-saving changes.

| Workflow | ID | Daily time | Work per run | Verified state |
| --- | --- | --- | --- | --- |
| Combatant Media daily review | `wflybxTsaURIh58b0cY` | 09:00 | At most eight oldest outlet rows, existing Rival Ads reads | Active, no draft |
| Command Source Reference daily scrub | `wflK1Rfm6oEhuCXjmAt` | 09:10 | Oldest weekly-due rows; 99 for the current 687-row directory, capped at 120 | Active, no draft |
| Country PMESII daily review | `wfltF3oE6NTLguczU4Z` | 09:20 | Up to 180 of 1,080 weekly-due cells | Active, no draft |

The two new schedules start on September 26, 2026: source reference at `2026-09-26T16:10:00.000Z`, PMESII at `2026-09-26T16:20:00.000Z`. Trigger checks returned those next times. Their first timer-driven runs had not occurred at the final status check. They are enabled, not yet proven by a scheduled execution.

Existing Combatant Media configuration and its credential binding were retained. No duplicate workflow, monitor, credential or manual replay was created for that job. Inspection of run `cmuh5csk106a9ya0bdiagcmof` confirms its September 25, 2026 09:00 Pacific scheduled execution succeeded: eight rows reviewed, eight advertising reads, zero monitor changes. Homepage responses included redirects and HTTP 403; those remain unconfirmed/unreachable, not claimed as successful page retrievals.

## New workflow validation

The existing repository scripts were supplied to the script-action installer. No application deployment or new credential was needed: `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` are supplied by the automation runtime. Live field metadata confirmed all referenced field IDs. Only the existing Combatant Media workflow holds the Rival Ads credential.

- Source Reference trigger `cmuik1c1s00oyya0bo9d9qacf`, script `cmuik1c8m0d7nym0bby4y4vw3`.
- PMESII trigger `cmuik1tbr00sxxz0cwm5xhbtc`, script `cmuik1tjh0d8jym0b2in25hsg`.
- Trigger and script-node checks succeeded for both workflows. Visual execution diagrams were added and their drafts published.
- Script-node validation did perform real maintenance writes, even though no explicit `--side-effect` flag was passed. This was independently verified in the tables: 99 Source Reference rows and 180 PMESII cells have `2026-09-26T15:39` review timestamps. This is an initial validation batch, not a timer-run receipt.
- Source Reference output: `checked: 99`, `waiting: 588`, `directory: 687`.
- PMESII output: `checked: 180`, `waiting: 900`, `directory: 1080`.
- Scripts update maintenance status/timestamps only. PMESII assessments and guidelines remain in place; source rows are not deleted. Countries emitted under `conductor` are proposals only. No mission submission, plan acceptance, agent generation, advertising-monitor change or message send occurs in either script.
- The existing bounded directory/country integration suite and GRIDICON lock tests passed: eight tests. The governed files remain byte-unchanged.
- A final independent workflow listing confirmed three workflows, all `isActive: true`, `hasDraft: false`, with one script action each.

## GRIDICON exception at the time of this activation

**Resolved by subsequent owner approval on 26 September 2026:** the managed GRIDICON weekly routine is now active. See [the approval, schedule and verification receipt](2026-09-26-gridicon-managed-automation.md). The text below records the earlier blocker and is retained as history.

`automation/gridicon-weekly.mjs` is a separate repository job, not a Teable automation workflow. It imports Node child-process/filesystem APIs and invokes Python. No compatible repository runner or scheduled workflow is present in the available snapshot; no routine was configured.

The optimizer writes the governed `src/localization_sandbox/gridicon_production_lexicon.json`. The existing [governance lock](../governance/gridicon-lock.md) states: “Any edit to any of these files — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test will fail.” It further requires: “Approvals are commit-scoped; a prior approval does not authorise a subsequent change.” General automation activation was applied to the operational maintenance workflows; it was not treated as approval for an unknown regenerated production lexicon or hash update.

GRIDICON was not run, modified, auto-promoted or falsely registered as a successful JavaScript automation. Its remaining requirement is a compatible repository runner with approved handling and review of regenerated artifacts. Task 98 records that outstanding setup. Thus all three native Teable automations are active; the fourth repository script remains explicitly unactivated.
