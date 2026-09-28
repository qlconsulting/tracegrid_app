# Command tool authority lock (hard)

The MCP tool authority of the Mission Commander, the Planning Agent, and every specialist is hard-governing logic. **Nothing here may be altered, weakened, or circumvented inside Cursor or Teable without strict written approval from the repository owner.**

## Scope of the lock

The following file is governed and its SHA-256 hash is enforced by `tests/tracegrid-command-tool-authority-lock.test.ts`:

| Path | Purpose |
| --- | --- |
| `lib/tracegrid/governance/command-tool-authority.ts` | Hard-coded blank-slate MCP assignment, tool map membership, skill authority, and assignment order. |

Any edit to that file — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test will fail. The failing hash test blocks CI. That block is intentional. It exists so no automated tool (Cursor agent, Teable automation, or any downstream integration) can silently drift this rule.

Call sites outside this file still have to keep the rule wired. The lock test checks that tool access uses `conductorMaySelfAssign`, the mission tool map uses `commandMapAgentIds`, skill resolution uses `commandAgentSkillIds`, mission assignment uses `assignmentAllowed`, and execution guidance includes `COMMAND_TOOL_RULE`. Those call sites may change for other reasons. Removing the rule call is a lock violation.

## What the rule requires

- Every agent starts each mission with no MCP tools. No agent holds an MCP tool before it is assigned.
- As intake begins, the Mission Commander (`a1`) assigns itself only the connected MCP tools the mission needs. It may release or reassign its own tools as the mission requires.
- When the run starts, the Mission Commander assigns MCP tools to the Planning Agent (`a2`) first, before plan acceptance, and then to each other agent after the owner accepts the plan.
- Every assignment except the commander's own stays inside the agent's domain: the catalog listing for a TraceGrid provider, or the agents registered for the server in `lib/tracegrid/mcp-registry.json`. Validation inherits the collector's integrations. An explicit administrator row still applies. A specialist never sees a tool outside its domain, and a connection with no registered domain stays closed to specialists until an administrator selects agents for it.
- The mission tool map lists each tool's domain agents plus the Mission Commander. Provider-app tools whose results TraceGrid cannot render stay out of the map. A registered server that is not connected appears as a non-renderable row and cannot be assigned.
- A grant that is explicitly disabled stays disabled for every agent, including the Mission Commander. A blocked registry server is never assigned.
- The command agents keep every built-in skill. A mission skill assignment, an empty override, or a saved selection cannot remove one.

## What is prohibited without strict owner approval

- Giving any agent a standing MCP tool that the Mission Commander did not assign for the mission.
- Assigning a specialist a tool outside its domain, or assigning any specialist other than the Planning Agent before plan acceptance.
- Assigning a revoked grant or a blocked registry server.
- Removing a built-in skill from either command agent through configuration, a mission assignment, or an empty override.
- Giving every specialist every MCP tool as a standing assignment.
- Rewriting `lib/tracegrid/governance/command-tool-authority.ts`.

## What is permitted with strict owner approval

- Changing the governed file when the repository owner has given strict written approval for that exact change. The SHA-256 hash in `tests/tracegrid-command-tool-authority-lock.test.ts` must be updated in the same commit.
- Adding a caller that keeps the existing rule. The governed file itself does not change.

## How the lock is enforced

`tests/tracegrid-command-tool-authority-lock.test.ts` computes the SHA-256 of the governed file and compares it to a frozen constant. The test fails with a clear diff whenever the file changes. The `test:command-tool-authority` npm script exists so any CI job or pre-merge check can run just this test.

If a Cursor agent proposes a change to the governed file, CI blocks the PR. If a Teable automation attempts to write the governed file, the write must go through a human-approved pull request that includes the corresponding test hash update. There is no other path. Teable automations must not edit this file directly.

## How to request an approved change

1. Open a draft pull request that describes exactly which governed behavior must change and why.
2. Update `tests/tracegrid-command-tool-authority-lock.test.ts` with the new SHA-256 hash in the same commit.
3. Wait for the repository owner's strict written approval. Approvals are commit-scoped; a prior approval does not authorise a subsequent change.

## Approval ledger

- 2026-09-27. Quintin: "Of note, the standing Mission Conductor and Planner all tool accessibility rule no longer applies. At the start of Mission Intake all agents start with a blank slate with the Mission Conductor dynamically assigning itself MCP's as the user intake process begins as previously stated and then doing the same for the other agents at the start of run execution starting with the planning agent." and "specialist agents must remain completely blind to tools outside their domain. They must only inherit the specific MCP servers assigned to their cluster." `lib/tracegrid/governance/command-tool-authority.ts` SHA-256 `a89ce3dcaddcfbc52ab730fff5dcd0f0cd817c43db21a5030c3e3d4a0409fc10`.
