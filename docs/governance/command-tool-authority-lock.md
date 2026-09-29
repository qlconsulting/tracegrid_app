# Command tool authority lock (hard)

The MCP tool authority of the Mission Commander, the Planning Agent, and every specialist is hard-governing logic. **Nothing here may be altered, weakened, or circumvented inside Cursor or Teable without strict written approval from the repository owner.**

## Scope of the lock

The following file is governed and its SHA-256 hash is enforced by `tests/tracegrid-command-tool-authority-lock.test.ts`:

| Path | Purpose |
| --- | --- |
| `lib/tracegrid/governance/command-tool-authority.ts` | Hard-coded blank-slate MCP assignment, tool map membership, skill authority, and assignment order. |

Any edit to that file — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test will fail. The failing hash test blocks CI. That block is intentional. It exists so no automated tool (Cursor agent, Teable automation, or any downstream integration) can silently drift this rule.

Call sites outside this file still have to keep the rule wired. The lock test checks that tool access uses `conductorMaySelfAssign`, the mission tool map uses `commandMapAgentIds`, skill resolution uses `commandAgentSkillIds`, mission assignment uses `assignmentAllowed`, and execution guidance includes `COMMAND_TOOL_RULE`. Those call sites may change for other reasons. Removing the rule call is a lock violation.

## API capability extension approved for this request

**2026-09-29 — Quintin, provider integration request (paraphrased):** add FUSE API features as potential mission tools alongside MCP tools, plus Bright Data, Value Add VC, Tavily, LocalTry and Connect Safely. The shared capability map and command assignment checks now admit reviewed catalog API operations on the same basis as connected MCP tools. This covers the matching rule wording, callers, regression assertions and hash. API admission verifies the registered endpoint, operation, schema digest, effect and probe classification; arbitrary HTTP tools gain no command authority. Account probes remain excluded. Provider connection and testing stay explicit administrator choices. Plan acceptance, mission-scoped grants, specialist revocations, source/agent contracts, containment, learning and exact-task approval stay in force. Catalog alignments do not become permanent grants. No provider collection, outbound messaging, automatic connection or intake provider execution is authorized by registration.

The MCP-specific references below describe the original rule; this approved extension also applies them to reviewed API capabilities. The original prohibition against unrelated specialist standing access remains.

## Administrator-only account tools approved for this request

**2026-09-29 — Quintin, media-provider and account-access request (paraphrased):** add TubeOnAI and Press Ranger for relevant media work, and restrict every MCP provider's account, credit, usage, billing and similar tools to administrators. This explicitly narrows command-agent entitlement and specialist assignment to mission-eligible tools. Existing grants, harmless-test flags, read-only reviews and exact-task approvals cannot delegate account tools to ordinary users or mission workers. Fresh discovery and the final dispatch check enforce the same boundary, including custom MCP endpoints and old stored tools. Verified administrators retain explicit diagnostics; diagnostic output does not become mission evidence or customer history. The shared API account/probe path uses the same boundary. The corresponding rule wording, callers, regression tests, CI wiring and fingerprints are covered by this request. Provider installation and testing remain explicit; no summary job, source search, collection, outbound action or publication is authorized by catalog registration.

## What the rule requires

- The Mission Commander (`a1`) and the Planning Agent (`a2`) are enabled for every mission-eligible connected TraceGrid MCP tool that the mission tool map can render. Account administration tools remain reserved for verified administrators.
- Those two agents are enabled for every built-in skill. A mission skill assignment, an empty override, or a saved selection cannot remove one.
- Every other agent keeps the tools and skills specified for that agent today. Catalog listings, validation inheritance, and explicit administrator rows stay in force for those agents.
- Provider-app tools whose results TraceGrid cannot render stay out of the mission tool map.
- During execution, after the owner has accepted the plan, the Mission Commander may task another enabled agent with a connected MCP tool when the commander deems that necessary. That assignment is the decision. It does not rewrite the standing per-agent specification.
- A specialist grant that is explicitly disabled stays disabled. The commander does not call a revoked specialist tool.
- An access override cannot remove a connected MCP tool or a built-in skill from the Mission Commander or the Planning Agent.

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
