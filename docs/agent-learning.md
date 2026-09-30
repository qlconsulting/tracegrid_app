# Mandatory agent learning

All mission execution paths use mandatory learning: stored MCP/API/managed-tool tasks, harmless tests, Mission Conductor plan/briefing generation, and the Mission Conductor's per-agent definition, reasoning, validation and QA stages. Intake preparation defers its learning to mission planning; see [Intake](#intake). Missing tables, partial reads, invalid records, review persistence failure, or unaddressed prior failures block dispatch. There is no disable switch.

## Intake

Intake preparation (source review, chat review, cues, prompt and optimize) does not read or publish learning, so it does not wait on the learning tables or block on recorded failures. Each intake run records a review receipt marked deferred to mission execution, and generation accepts that receipt only for intake.

Each intake outcome is still recorded in the journal as pending learning, one record per intake method, so repeated preparation does not grow the journal. The learning review starts once mission execution has started: when that user's mission reaches its first Mission Conductor stage, those records are saved to the learning tables, and the Mission Conductor's full review of its Success and Failure tables then runs and includes them. The all-agent review after plan acceptance includes them too.

Only a stage of the same user's mission saves that user's intake records. The learning storage accepts them from a mission handler only while one of that user's missions is under way. Other saves, including tool and source-retrieval runs and the administrator's learning tables view, leave intake records waiting.

## Storage and methodology identity

Each of the twelve configured agents has a distinct native Success and Failure table (24 total). Exact table and field IDs are in `lib/tracegrid/runtime/learning-tables.json`; native schemas are in `schema/`. Each table has a unique required Method Key and stores methodology, outcome, first run/task/mission references, source agent, recorded time and a structured record. No learning data is seeded.

Records retain approach, ordered steps, validation criteria, contract/configuration fingerprints, parameter shape, revision reason and addressed failure keys. Repeated procedures reuse the existing row in the appropriate outcome table; individual runs retain their own audits. Successful transport or schema checking is distinguished from validated intelligence. A failure record does not invent a root cause.

Method fingerprints normalize whitespace, case and object-key order. They exclude task/run IDs, mission subjects, timestamps, revision prose and incidental argument values. Steps, validation, contracts, argument shape and substantive agent configuration distinguish methods. This is deterministic procedure deduplication, not semantic equivalence between arbitrarily paraphrased methodologies. A rationale-only edit cannot bypass a previous failure.

## Isolation and oversight

Ordinary agents read only their own table pair, selected from the server's stored task identity. Workers cannot browse the administrator registry or learning API. Administrator UI access to all agents does not grant workers cross-agent knowledge.

Mission Conductor reviews all pairs and retains its own assignment-method outcomes for specialist executions. Its plan/briefing generation receives historical outcomes as context to improve analysis and tasking. Specialists never receive conductor history or another agent's memory. Tools only receive the assigned operation and arguments; memory does not authorize additional actions.

Both tables are paginated in full before execution, without a recent-history cutoff. Persisted review receipts record time, counts, repository hash, matched success and addressed failures. Full records are passed to the execution context but are not duplicated into every journal snapshot. Immediately before a tool dispatch, the runtime repeats authorization and learning review. Exact previously failed methods are blocked, even if they also succeeded. Related failures require changed procedure/configuration/contract, a reason, and all relevant failure keys. The Success & Failure tab provides the revision form.

New agents must have their table pair provisioned before they can run. Mission Conductor performs plan/briefing generation and also runs scoped specialist cognition and QA with per-run AxiomForge definitions. Conductor storage authorization remains distinct from administrator identity, and its learning reads are explicitly scoped to the assigned agent. There is no background autonomous mission scheduler.

## Atomic outcomes and recovery

Tool completion atomically commits task status, result, evidence, QA handoff and pending learning entries to the durable journal. Publication to native learning tables is idempotent and protected by Method Key uniqueness. Failed publication cannot erase a result or permit duplicate provider calls. A later review or administrator learning read flushes pending entries first; if publication remains unavailable, execution stays blocked. Cognitive runs likewise reserve and record outcomes. Concurrent generation for the same agent is blocked.

Interrupted or indeterminate calls stay reserved for reconciliation and are never retried automatically. Saved revisions affect new runs, not history. Learning tables have no pruning or record-count cutoff; application/model storage limits still apply and failures stop execution rather than silently dropping history.

## Integrations and clean workspace

Admin Overview and Integrations show only stored connections. Shared connection controls remain above the agent list; each agent has Tool Permissions, Agent Skills, RAG, Agent Specification, System Prompt, Behavioral Docs and Success & Failure tabs. The [built-in skill library](agent-skills.md) supports saved agent defaults and mission-specific overrides. Resolved instructions and versions participate in learning and reservation fingerprints. Skills and instructions do not themselves grant tool access.

Delete connection revokes its tools and grants and removes queued tasks. Completed audits, evidence and learning remain. A connection with a running/unreconciled invocation cannot be deleted. Deleting the app registry entry does not revoke the owner's separately managed Teable credential.

Illustrative intelligence, metrics, connections, graph nodes and run history have been removed. Data-backed pages show stored results or clear empty states; collection features without stored data remain empty. Reports require collected mission evidence and use Teable credits.

## Verification

`pnpm test:tracegrid` includes controlled tests covering isolation, conductor access, pagination, method deduplication, failure blocking, revision handling, recovery, deletion, scoped skill assignments and cognitive learning alongside runtime/authentication tests. `tests/tracegrid-learning-live.ts` verifies real native uniqueness with a temporary record and removes it. `pnpm test:storage-live` checks native journal persistence in an isolated namespace. Neither makes external provider or billable model calls.
