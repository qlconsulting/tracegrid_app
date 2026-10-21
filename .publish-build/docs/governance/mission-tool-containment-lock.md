# Mission tool containment lock

**TraceGrid mission tool containment** is locked governance. It changes only with Quintin's exact written approval.

## The rule

A user account cannot, in any circumstance, initiate an automation in Teable or in any external tool. Every tool execution a mission initiates must return its result for rendering in the TraceGrid app. A tool whose result is viewed by signing in to an external dashboard, or that sets up, starts or sends anything outside the current mission (an automation, schedule, trigger, workflow, campaign, monitor, subscription, message, post, call or record kept in an external system), is refused even with approval. Administrator accounts are the only exception.

## How it is enforced

- `lib/tracegrid/governance/mission-tool-containment.ts` holds the rule and `missionToolContainmentViolation`.
- `authorizeTask` in `lib/tracegrid/runtime/engine.ts`, which every tool execution passes through, applies it before any write approval. A refusal is `permission_denied` and names the rule. No approval, including an administrator's approval of the exact task, overrides it. A collection task on a tool GRIDLOCK routed for the run needs no write approval, and containment still refuses it first when the rule applies.
- Only an administrator identity is exempt. Every other identity is contained, including the agent worker that executes mission tasks, because the runtime mission record does not record who started the mission. Administrators run contained tools under their own account.
- Read-only tools and reviewed public page reads return their results into TraceGrid, so only the provider-dashboard block (`lib/tracegrid/result-access.ts`) applies to them. For other tools, the tool's name and title are checked for automation words (schedule, trigger, workflow, campaign, monitor, subscription and the like), for outbound actions (send, post, publish, invite, connect, dial, share, comment, follow), and, for write tools, for changes to records kept in an external system.
- No application route or library code may call a Teable automation or workflow API unless it requires an administrator. The lock test scans `app/` and `lib/` for such calls.

## Frozen hash

| File | SHA-256 |
| --- | --- |
| `lib/tracegrid/governance/mission-tool-containment.ts` | `49167b274a58551159f4a5cb122c73ca7613aca34658d3c41bb00efd6933f7f6` |

`tests/tracegrid-mission-tool-containment-lock.test.ts` fails if the governed file changes, if `authorizeTask` stops applying the rule before approvals, or if a user or worker could run an automation, outbound or dashboard-only tool. Run it with `pnpm test:mission-tool-containment`.

## Changing the rule

Change the governed file, the hash above and the hash in the lock test together, and only in a request where Quintin approves that exact change in writing. Record the approval below.

## Approval ledger

| Date (UTC) | Approved by | Change |
| --- | --- | --- |
| 2026-09-27 22:19 | Quintin | Rule created: "a hard governed rule should be that the user cannot, in no circumstance, initiate an automation in teable or any external tools. All tools executions that they initiate via their mission intake must be only those capable being rendered in the Trace Grid app not those needing permissions to log into an external dashboard or that will cause automations taking place outside of the current mission. As always the admin accounts are the exception to this governing rule." |
