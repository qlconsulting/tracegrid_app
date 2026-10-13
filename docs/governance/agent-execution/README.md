# TraceGrid execution governance and mission lifecycle

The three supplied articles and the user's lifecycle prompt are preserved in `v1/`. On 2026-09-30 the owner moved all learning after mission completion, so STEP 3 of `agentic-loop.md` is now Review mission feedback and STEP 14 is now Queue post-mission learning and remain available. Success and failure tables are not read during a mission; when the mission ends, TraceGrid saves every queued outcome and exercises learning for all agents. The implementation requirements say the same. The other documents are unchanged. The checked package is `lib/tracegrid/governance/execution-v1.json`, version 1. Its serialized SHA256 is `41b7506e86547a5a68fd6db59b57879154b238300422ee6846c2e08b4190e2ab`. Each document also has its byte length and SHA256. Changes require an administrator-controlled application release. There is no ordinary mutation endpoint. System Administration exposes authenticated inspection and original downloads.

This package supplements the existing locked four-document Mission Conductor foundation; it does not replace or modify that foundation. The universal fourteen-step guidance, role addendum, domain-specific source rules and recovery rules are loaded into agent configuration. No mission stage reads learning; every mission run ends with learning for all agents. Tool and cognitive operations persist structured handoffs that reference their recorded outputs. Handoffs describe observed execution outcomes, not hidden reasoning or a claim that every operation independently ran all fourteen stages.

## Atomic terminal persistence

Mission outcome, retained mission inputs, lifecycle metadata, audit records and any active-workspace reset share one compare-and-swap journal commit in the existing Teable runtime journal. Full provider evidence remains in immutable completion records; tasks, specifications, configuration references, diagnostic output, validation decisions, reports and pending Success/Failure learning remain associated with the original mission ID. Nothing is deleted on reset.

`Complete`, `Conditional`, `Escalated`, `Failed`, `Blocked` and `Cancelled` are distinct recorded outcomes. Only `completed` with invocation-backed evidence, a nonempty final product and independent passed QA qualifies for a completed-intelligence notification. Conditional closure requires an evidence-backed saved draft and a stated limitation; it does not pass QA or claim completion.

An approval wait or a planning blocker that can still be revised is recorded without ending the active mission. Indeterminate outcomes are recorded as escalated with the workspace retained. Running/uncertain provider work and active cognitive reservations cannot be cancelled, reset, or automatically replayed. Read-only status projection of an expired lease remains read-only and reports the need for reconciliation.

Explicit native mission commands support `cancel`, settled-expiry `reconcile`, and `conclude` (blocked, escalated or conditional, with a reason). They require the authenticated owner and reject running or uncertain operations. Expiry reconciliation permits closure only after the lease expires and all recorded provider/model operations are settled; an explicit indeterminate outcome still requires separate outcome confirmation. Unstarted queued tasks are marked cancelled when the mission ends. A new mission gets a new UUID; it cannot reuse a prior mission's interim evidence, task state or artifacts. Duplicate submission and step IDs return their saved record before any lifecycle mutation.

## Workspace and history

The server owns `activeMissionId`, its start timestamp and workspace revision. Browser PATCH operations can change only draft, plan and briefing fields, with the expected revision. A stale tab cannot replace a newer draft or overwrite terminal reset. A running mission's draft cannot be edited in place. Briefing generation resolves the active mission ID, never a historical record with the same name.

The New mission action first saves any unsaved draft, archives the previous workspace and resets to application defaults. It clears mission description, source preferences, dates, language, confidence target, feature preferences, supplemental material, intake receipts and per-mission skill selections. Explicitly reusable agent defaults, governed configuration and isolated learning remain available.

Operational views default to the active mission ID. The mission selector can inspect historical records without loading them into execution context. Mission Intake retains native mission history and saved run URLs; saved drafts, plan-only output and reports are available in workspace history in Mission Intake and Executive Briefing. Evidence and Validation expose recorded claim-specific assessments and prior values. Evidence history uses revision-based pagination and reads completion payloads instead of repeated full-state snapshots, so earlier records remain accessible beyond the first hundred results. History reads use a short cache keyed by the current journal revision; writes invalidate it. Existing entity/relationship stores are not deleted, copied into new missions or populated with invented records.

On save failure, the browser retains its in-memory draft and attempts a session-local backup. It offers download, reviewed restoration, save retry and reload. Local drafts are not automatically restored over a newer persisted workspace. Draft backup is not a durable copy of provider execution.

## Deployment and degraded persistence

All deployment modes use the existing authenticated Teable adapter and configured `TEABLE_API_URL`:

| Configuration | Values / behavior |
| --- | --- |
| `TRACEGRID_TEABLE_MODE` | `TEABLE_CLOUD` (default), `TEABLE_LOCAL_SELF_HOSTED`, `TEABLE_PRIVATE_NETWORK`, `TEABLE_DISABLED_OR_UNAVAILABLE` |
| `TRACEGRID_DEGRADED_PERSISTENCE` | `retain-memory` (default), or `local-queue` when approved |
| `TRACEGRID_RECONCILIATION_DIRECTORY` | Required absolute private storage directory for approved `local-queue` mode |

No environment bindings were added or replaced by this change. Disabled/unavailable storage blocks external execution and workspace reset; no unaudited offline collection is permitted. Cached/local intelligence is not represented as reviewed data.

Failed result commits are retained as exact pending commit candidates. Once storage answers again, the next save on that server saves them first, oldest first and with the same failure and recovery audit events, but only while the expected journal version is still current; a candidate already saved at its own version is dropped, and a later send of the same commit stands in for its candidate. With the default policy these candidates survive only while the server process remains available. Approved local queuing uses a configured private directory, file mode 0600 and integrity checks; the operator must supply persistent storage if recovery across host replacement is required. No extra Teable table or parallel mission database is created.

Authenticated System Administration exposes pending metadata and **Retry persistence only**. Reconciliation recognizes already-committed IDs, otherwise writes only when the expected journal version is still current. If another writer advanced the journal past a candidate that is not saved at its own version, it refuses to overwrite state and requires manual reconciliation, and every later save on that server stays refused until then. It never invokes a provider/model or advances a mission. The reconciled commit includes failure and recovery audit events. Reading persistence status never dispatches work, saves or reconciles pending commits, or creates a local queue directory.

## Source scope and assessments

Intake includes the supplied grouped source taxonomy, All Sources, Clear Sources and the required explanatory wording. No user preference is distinguished from explicit All Sources. Keywords are optional, bounded to twenty terms and retained as structured query hints. Scope, keywords, language and other input changes invalidate prior intake receipts through the snapshot digest.

A selected category grants no access. Existing registry eligibility, GRIDLOCK routing, exact task approval for tools GRIDLOCK did not route, dispatch-time revocation and provider provenance still govern execution. Both native and signed planning validate source selections; collected results must cover the requested categories. Open date boundaries remain explicit. Translation preferences are stored, but translated execution is blocked until a reviewed translation integration exists.

Collection starts with Unknown weight, Received evidence, Unknown independence, Pending Validation and Indeterminate confidence contribution. New governed runs require the validation agent to provide a claim-specific assessment before synthesis. It records weight, rationale, evidentiary status, independence, validation, confidence contribution and relevant source dimensions. Every review is tied to the original evidence, mission and cognitive run. The UI projects these immutable decisions into current assessments and their prior values; it does not overwrite the original collection record. Original quotations and source URLs still undergo deterministic provenance checks, and QA remains independent.

## Tool calls and approval

Every tool whose results render in TraceGrid is available to an agent when GRIDLOCK assesses it as relevant to that agent's mission. That covers MCP servers, API providers, Teable-managed connections and native tools. The Mission Tool Map holds a row for each such connected tool (`renderableMcpTools`, `renderableApiTools` and the native rows in `lib/tracegrid/tool-map.ts`). GRIDLOCK binds rows by the Abstract MCP Categories it resolves for each run. When a run has GRIDLOCK routing, the planner is offered only tools that routing holds.

GRIDLOCK routing is also the only condition under which an agent calls a tool without the owner's approval. When the owner accepts a plan, each mission grant records whether that step's routing held the tool (`lib/tracegrid/conductor/gridlock-grants.ts`). The runtime (`authorizeTask` in `lib/tracegrid/runtime/engine.ts`) then runs a collection task on a routed tool whatever its effect: read, write, unknown or credit-spending. It asks for no exact-task approval.

- TraceGrid mission tool containment still applies first and is unchanged. A tool whose result is viewed in a provider's own dashboard, or that sets up an automation, sends anything outside the mission or changes an external record, is refused for mission workers, with or without routing.
- Only a run with no GRIDLOCK routing at all, such as a controlled run with no provider connection, keeps the earlier rule: read-only tools run, and any other waits for the owner's exact-task approval.
- The owner still accepts each collection plan once before tasking. Standing grants cannot carry the routing mark, and the administrator grant route rejects it.

Owner instruction, 28 September 2026. Quintin: "I want the agents to be able to call all tools without requiring all my approval pending tools map to their tasks/mission", "The only stipulation is the tool routing for each run be run through the established GRIDLOCK", and "The rule not allowing users to initiate tools that render outside of the TraceGrid app still stands but all tools that can render outputs in the TraceGrid app should be available if they are accessed as being relevant to an agents mission".

Confirmed collection failures can proceed to the next independently planned, assigned task. Recovery decisions and gaps are preserved. Revoked permissions and uncertain outcomes stop immediately. Missing tools, dependencies and remaining coverage gaps are disclosed; guidance never adds grants or silently expands Source Scope.

## External prerequisites and capability boundaries

- **Cloudfilt:** no site integration, public snippet, private configuration or verified server contract is currently supplied. The official service generates frontend/backend integration material for each site through its dashboard. Administration explicitly reports this as not configured. No invented protection or unverified third-party script was added. Existing authentication, same-origin restrictions, signed machine requests and exact execution permissions remain enforced. Official reference: https://docs.cloudfilt.com/integrations/api-json
- **Background execution:** the current runtime continues through explicit bounded commands and persisted handoffs. A durable asynchronous scheduler, dependent browser sessions, long provider jobs and continuous entity/relationship updates still need reviewed provider contracts and a supported worker deployment. The documents are governing requirements; their presence does not imply these capabilities are installed.
- **Live providers and UI:** no live collection, mission replay, credential rotation or publication is part of these implementation checks. The managed Preview refused connections during verification. Automated tests and a successful build do not establish live collection or browser layout verification.
