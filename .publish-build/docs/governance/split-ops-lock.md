# TraceGrid split ops lock (hard)

The per-run MCP tool limit and TraceGrid split ops are hard-governing logic. **Nothing here may be altered, weakened, or circumvented inside Cursor or Teable without strict written approval from the repository owner.**

## Scope of the lock

The following file is governed and its SHA-256 hash is enforced by `tests/tracegrid-split-ops-lock.test.ts`:

| Path | Purpose |
| --- | --- |
| `lib/tracegrid/governance/split-ops.ts` | The 15-tool limit per agent per run, priority ordering by necessity, TraceGrid split ops across the 32 replicas, and the Mission Commander's split ops directive. |

Any edit to that file — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test fails.

Call sites outside this file must keep the rule wired. The lock test checks that:

- mission assignment in `lib/tracegrid/conductor/store.ts` rejects any assignment that `toolAssignmentViolation` flags;
- the Mission Conductor in `lib/tracegrid/conductor/interactive.ts` builds every agent's run tools with `allocateAgentTools` and issues `splitOpsDirective`;
- source replicas in `lib/tracegrid/conductor/source-handoff.ts` open through `replicaRoom`;
- execution guidance and the planning catalog include `SPLIT_OPS_RULE`;
- the run contract caps each replica half at `AGENT_RUN_TOOL_LIMIT`.

GRIDLOCK tool coverage in `lib/tracegrid/conductor/tool-coverage.ts` keeps the rule: before the owner reviews a plan, it
gives each tasked agent one task per relevant MCP server GRIDLOCK bound for it and fills the agent to
`AGENT_RUN_TOOL_LIMIT`. When more than 15 servers in resolved categories are required, the plan holds up to 30 of them,
so the governed `allocateAgentTools` directs the agent into split ops at assignment. `tests/tracegrid-tool-coverage.test.ts`
checks that wiring.

Those call sites may change for other reasons. Removing the rule call is a lock violation.

## What the rule requires

- Each agent holds at most 15 MCP tools in a run. This includes the Mission Commander and the Planning Agent. Their standing enablement for every connected MCP tool under the command tool authority lock is not a per-run assignment.
- When the Mission Conductor or the router finds more than 15 tools for one agent, the list is ordered by how necessary each tool is to mission success: required tools first, then higher necessity, then tool ID so the order never varies. The top 15 are used.
- Only when more than 15 tools are required for mission success does the Mission Commander direct that agent into TraceGrid split ops. Replicas 1 to 16 hold the 15 highest-priority required tools. Replicas 17 to 32 hold the next required tools, up to 15.
- Under split ops each half opens at most 16 replicas, and a replica only runs on a tool from its own half. No replica holds more than 15 tools.
- Required tools beyond those two sets are not assigned and are reported to the owner as gaps.
- During execution the Mission Commander may still task a specialist with a connected MCP tool under the command tool authority lock. That tasking stays within this limit. When it would take an agent past 15 required tools, the agent enters split ops. When both halves are full, no further tool is assigned.

## What is prohibited without strict owner approval

- Assigning an agent more than 15 MCP tools in a run outside split ops, or more than 15 to either replica half.
- Using split ops when 15 or fewer tools are required.
- Ordering tools by anything other than the governed priority.
- Adding a code path, flag, override, environment variable, Teable row, or data field that assigns run tools without the governed checks.
- Rewriting `lib/tracegrid/governance/split-ops.ts`.

## What is permitted with strict owner approval

- Changing the governed file when the repository owner has given strict written approval for that exact change. The SHA-256 hash in `tests/tracegrid-split-ops-lock.test.ts` and the owner instruction record below must be updated in the same commit.
- Adding a caller that keeps the existing rule. The governed file itself does not change.

## How the lock is enforced

`tests/tracegrid-split-ops-lock.test.ts` computes the SHA-256 of the governed file and compares it to a frozen constant. The test fails whenever the file changes. `pnpm test:split-ops` runs it alone, and `pnpm test:tracegrid` includes it.

The CI job in `.github/workflows/governance-locks.yml`, the owner rule in `.cursor/rules/owner-governance-locks.mdc`, and `.github/CODEOWNERS` are themselves locked under the Axiom Forge optimize lock. Listing this lock in those files requires the owner's written approval of that exact change.

If a Teable automation attempts to write the governed file, the write must go through a human-approved pull request that includes the corresponding test hash update. Teable automations must not edit this file directly.

## Owner instruction

- 2026-09-27. Quintin: "Also, we need to hardcode that the max number of tools each agent can have per run is 15. This is governed logic that should be locked." and "This will be known as Trace Grid split ops and should only be used when over 15 MCP tools are deemed to be required for mission success. Again, this is hard logic that needs to be locked and only corrected with my permission." Governed file SHA-256 `c53a07f75a35607b5d4ae30a9a07ab3e95f4005a428d3f087ae91780ea70ca84`.
- 2026-09-28. Quintin: "What safeguards do we have in place to ensure that all MCPs relevant to an agents tasks are exercised for every run up to the 15 limit and that given a task is to determine that more than 15 are needed that GRIDLOCK initiates split ops? Review the code to see if we have enforcers in place and if we dont, implement them" This adds GRIDLOCK tool coverage as a caller that keeps the rule. The governed file and its SHA-256 `c53a07f75a35607b5d4ae30a9a07ab3e95f4005a428d3f087ae91780ea70ca84` are unchanged.
- 2026-10-02. Quintin: "You have my approval to refine governed logic if needed." and "we need to create a governed tool ehaustion rule". A failed task is moved to another accessible tool only after `allocateAgentTools` accepts that tool inside the same 15-tool and split-ops limits. The governed file and its SHA-256 `c53a07f75a35607b5d4ae30a9a07ab3e95f4005a428d3f087ae91780ea70ca84` are unchanged.
- 2026-10-11. Quintin: "I approve all changes which you have my approval to make in the code base." The parent search now counts as one of its agent's replicas, so an agent holds at most 32 in flight, or 16 on each split-ops half, the search included. Before, the search was not counted and 33 could run. The room is counted in `lib/tracegrid/conductor/collection-concurrency.ts`. The governed file and its SHA-256 `c53a07f75a35607b5d4ae30a9a07ab3e95f4005a428d3f087ae91780ea70ca84` are unchanged.

## How to request an approved change

1. Open a draft pull request that describes exactly which governed behavior must change and why.
2. Update `tests/tracegrid-split-ops-lock.test.ts` with the new SHA-256 hash in the same commit.
3. Wait for the repository owner's strict written approval. Approvals are commit-scoped; a prior approval does not authorise a subsequent change.
