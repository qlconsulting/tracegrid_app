# Mandatory agent learning

Every mission run ends with learning for all agents. No mission stage reads, saves or waits on learning: intake, source recovery, mission launch, planning, plan review, agent definition, assignment, tool execution, validation, consolidation, QA and reporting all run without it; see [During a mission](#during-a-mission). When the mission ends, its outcomes are saved and every agent's Success and Failure tables are reviewed; see [After the mission ends](#after-the-mission-ends). A learning failure never blocks a mission or changes its saved result. There is no disable switch.

## During a mission

These stages read no Success or Failure records, apply no saved learning revision, put no learning into a prompt, save nothing to the learning tables and never block on a recorded failure or unavailable learning storage. Each run records a review receipt marked deferred until the mission ends.

Their outcomes are still recorded in the journal as pending learning, including the Mission Conductor's tasking outcome for each specialist tool run. Intake keeps one record per intake method, so repeated preparation does not grow the journal.

## After the mission ends

A mission ends when it completes, fails, is cancelled, or is concluded or reconciled by its owner. Right after that final save, TraceGrid saves the mission's pending outcomes, that user's pending intake and source-recovery outcomes, and any outcomes still waiting from that user's earlier ended missions. It then reads every agent's Success and Failure tables in full and records the review with the mission. Outcomes of missions still under way wait for their own end.

Approved missions advance through the signed background runner, so a mission that finishes there learns inside the runner right after its final saved step; no page visit or status refresh waits on it. When the owner cancels, concludes or reconciles a mission, the review is claimed before TraceGrid replies, and the saving and reading run after the reply is sent, so learning never delays those buttons. The Mission Console keeps refreshing until learning finishes. Where the host cannot keep work running after a reply, as in tests and scripts, learning runs before the reply instead.

The learning storage accepts intake outcomes from a mission handler only after one of that user's missions has ended. If saving or reading fails, the review is recorded as failed and the Mission Console offers Retry learning. The mission result, evidence and workspace reset are already saved and do not change.

## Storage and methodology identity

Each of the twelve configured agents has a distinct native Success and Failure table (24 total). Exact table and field IDs are in `lib/tracegrid/runtime/learning-tables.json`; native schemas are in `schema/`. Each table has a unique required Method Key and stores methodology, outcome, first run/task/mission references, source agent, recorded time and a structured record. No learning data is seeded.

Records retain approach, ordered steps, validation criteria, contract/configuration fingerprints, parameter shape, revision reason and addressed failure keys. Repeated procedures reuse the existing row in the appropriate outcome table; individual runs retain their own audits. Successful transport or schema checking is distinguished from validated intelligence. A failure record does not invent a root cause.

Method fingerprints normalize whitespace, case and object-key order. They exclude task/run IDs, mission subjects, timestamps, revision prose and incidental argument values. Steps, validation, contracts, argument shape and substantive agent configuration distinguish methods. This is deterministic procedure deduplication, not semantic equivalence between arbitrarily paraphrased methodologies. A rationale-only edit cannot bypass a previous failure.

## Isolation and oversight

Ordinary agents read only their own table pair, selected from the server's stored task identity. Workers cannot browse the administrator registry or learning API. Administrator UI access to all agents does not grant workers cross-agent knowledge.

Mission Conductor reviews all pairs after each mission and retains its own assignment-method outcomes for specialist executions. Mission stages do not receive historical outcomes. Specialists never receive conductor history or another agent's memory. Tools only receive the assigned operation and arguments; memory does not authorize additional actions.

The post-mission review paginates both tables of every agent in full, without a recent-history cutoff, and records time, counts and a repository hash with the mission. Immediately before a tool dispatch, the runtime repeats authorization; it does not review learning during a mission. Mission records saved before learning policies existed keep their original checks: exact previously failed methods are blocked, and related failures require a changed procedure, configuration or contract, a reason, and all relevant failure keys. The Success & Failure tab provides the revision form.

New agents need their table pair provisioned; until then post-mission learning cannot save their outcomes and records a failure. Mission Conductor performs planning and briefing generation and also runs scoped specialist cognition and QA with per-run AxiomForge definitions. Conductor storage authorization remains distinct from administrator identity, and its learning reads are explicitly scoped to the assigned agent. There is no background autonomous mission scheduler.

## Atomic outcomes and recovery

Tool completion atomically commits task status, result, evidence, QA handoff and pending learning entries to the durable journal. Publication to native learning tables is idempotent and protected by Method Key uniqueness. Failed publication cannot erase a result or permit duplicate provider calls. Post-mission learning saves pending entries; the administrator's learning view saves only outcomes that were never deferred. If publication is unavailable, the mission result stays saved and learning can be retried; execution is not blocked. Cognitive runs likewise reserve and record outcomes. Concurrent generation for the same agent is blocked.

Interrupted or indeterminate calls stay reserved for reconciliation and are never retried automatically. Saved revisions affect new runs, not history. Learning tables have no pruning or record-count cutoff; application/model storage limits still apply, and a failed save is recorded on the post-mission review rather than silently dropping history.

## Integrations and clean workspace

Admin Overview and Integrations show only stored connections. Shared connection controls remain above the agent list; each agent has Tool Permissions, Agent Skills, RAG, Agent Specification, System Prompt, Behavioral Docs and Success & Failure tabs. The [built-in skill library](agent-skills.md) supports saved agent defaults and mission-specific overrides. Resolved instructions and versions participate in learning and reservation fingerprints. Skills and instructions do not themselves grant tool access.

Delete connection revokes its tools and grants and removes queued tasks. Completed audits, evidence and learning remain. A connection with a running/unreconciled invocation cannot be deleted. Deleting the app registry entry does not revoke the owner's separately managed Teable credential.

Illustrative intelligence, metrics, connections, graph nodes and run history have been removed. Data-backed pages show stored results or clear empty states; collection features without stored data remain empty. Reports require collected mission evidence and use Teable credits.

## Verification

`pnpm test:tracegrid` includes controlled tests covering isolation, conductor access, pagination, method deduplication, failure blocking, revision handling, recovery, deletion, scoped skill assignments and cognitive learning alongside runtime/authentication tests. `tests/tracegrid-learning-live.ts` verifies real native uniqueness with a temporary record and removes it. `pnpm test:storage-live` checks native journal persistence in an isolated namespace. Neither makes external provider or billable model calls.
