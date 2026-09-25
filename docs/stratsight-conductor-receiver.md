# StratSight mission receiver

## Ownership

StratSight is an optional intake and display client. TraceGrid also runs missions directly through its own interface; see [Standalone missions](standalone-missions.md). TraceGrid is the sole durable system of record for mission intake, runs, stage diagnostics, agent definitions, provider invocations, provenance, validation, QA/QC, consolidated results and agent/system learning. StratSight may retain a session-bound reference to a TraceGrid run; that pointer is not a mission or learning database.

This change is confined to the active TraceGrid builder. It does not publish either app, change credential bindings, add permanent tool grants, add database tables, or retire TraceGrid's own Netlify worker. It introduces no calls to StratSight's retired preview-provider adapters. The existing signed worker remains the provider credential boundary.

## Wire contract and authentication

The receiver is **POST `/api/conductor`** with `stratsight-conductor-v1`, a UUID `requestId`, and `capabilities`, `retrieve-source`, `submit` or `status`. `retrieve-source` accepts only a public URL and returns the bounded `{ protocol, requestId, status, attempts, blockers, source? }` retrieval receipt. It is preparatory source intake: it never creates mission evidence or establishes validation, QA or completed intelligence. Its schema was reviewed against the saved StratSight `lib/conductor-contract.ts`, `CONDUCTOR_BRIDGE.md`, and their mission/source/scope dependencies on 2026-09-23. The live AxiomForge agent-mode source was also inspected.

StratSight validates the intake receipt locally and strips it in `bridgeInput` before signing. The receiver therefore accepts `input: { missionRequest, contentSource, features }` without a receipt. It preserves the original objective, request, source metadata/text, optional intake prompt, source categories, time boundaries/timezone, output-language instruction and feature selection. Unknown privilege/configuration fields and unknown feature IDs are rejected. An export-only selection is not an analytical mission.

Required headers:

- `x-stratsight-app`: `appaUpTBki7H5VMY1FQ`
- `x-stratsight-base`: `bsefETWqluitbiLBUXL`
- `x-stratsight-timestamp`: integer milliseconds, within five minutes in either direction
- `x-stratsight-signature`: canonical base64url Ed25519 signature

The verified bytes are exactly:

```text
<timestamp>\nPOST\n/api/conductor\n<raw UTF-8 JSON bytes>
```

The key is the existing server-side `STRATSIGHT_PUBLIC_KEY` binding. Request bodies are streamed with a 512 KB bound. Any browser `Origin`, including `null` or an empty header, is rejected. Middleware exempts only the exact machine path; the route performs its own authentication. Other API routes retain their browser-session policy. Machine verification does not synthesize an administrator session or permit connection, grant or configuration changes.

## Storage, replay and recovery

`conductorRuns` extends the existing format-1 runtime state in the **existing TraceGrid journal table** (`tblxoLPeQMQt0CYUwoF`). The initial input, reservation, caller, request ID, raw body SHA-256, execution deadline and per-run token commit before generation or provider calls. Existing records remain compatible with an absent `conductorRuns` field.

The journal's database-enforced version key and compare-and-swap protect concurrent submissions across app instances. Repeating the same caller/request ID and exact signed body returns the original run; changing that body returns 409. Duplicate submission never restarts execution, including after a process restart, blocked stage or lost response.

`capabilities` and `status` only read storage. `retrieve-source` is separately reserved in the journal before provider work and is the only bridge action that can perform this bounded public-source recovery. Capabilities maps real registered tool IDs, connection IDs, effects, current availability and eligible enabled agents. Enabled agents can receive narrow mission assignments without permanent tool grants; explicit disabled permissions still deny assignment. It does not perform discovery, invoke tools, grant access or report static provider counts. `ready` describes registry/configuration prerequisites, not a guarantee that every requested source or live provider is available. Status resolves only a run owned by the pinned caller.

Since 2026-09-25, signed submissions use the same checkpointed proposal stages as native intake and stop at the required human review gate. Each planning advance receives a bounded 110-second lease; no collector tasks, mission tool grants or provider evidence are created. The current signed protocol has no human-owner binding or plan-acceptance action. A machine signature cannot substitute for the signed-in owner, so signed submissions remain proposals; execution requires an authenticated owner-bound mission through native TraceGrid intake. This supersedes the earlier synchronous signed-submit execution path. Status, repeated submissions and polling never resume work.

A persisted deadline allows read-only status to project an interrupted active execution step as **indeterminate**. A saved proposal waiting for its owner remains **planning**, with its review stage pending; it does not become failed or indeterminate merely because time passes. That projection does not update the journal or restart work. Known timeouts and interruption failures are recorded when the process can still commit. A blocked or indeterminate submission requires operator review; this contract has no automatic approval/resume action. A new request ID is not a substitute for reconciling an ambiguous prior call.

The journal retains its existing 12 MiB snapshot bound. Oversized saves fail rather than pruning history, moving records to StratSight, or silently starting another storage system.

## Restricted storage and learning scope

The browser-authenticated native journal and learning adapters also recognize a verified, request-local conductor storage scope. This is distinct from browser identity and is entered after signature/body validation in the machine receiver or administrator authentication and request validation in the standalone mission handler. General administrator APIs continue rejecting the machine worker identity.

Agent learning gets an additional request-local scope: specialists read only their own Success/Failure pair; Mission Conductor can perform its existing cross-agent oversight. Machine learning publication is limited to the caller's assigned mission agents and previously committed pending outcomes. A machine request does not flush unrelated browser-owned mission outcomes. Read-only capabilities/status do not flush learning.

All cognition still runs through `runCognitive`; tool execution uses `createAgentRuntime` and the existing adapters/Netlify worker. Tool dispatch checks current grants, enabled flags, connection/schema revisions, arguments, exact-task approval and mandatory learning both at reservation and immediately before dispatch. Signature verification cannot create a permanent grant or approve a write/unknown-effect operation. The Conductor can persist mission-specific assignments from the eligible catalog; those assignments do not change global agent permissions.

## Agent definitions and execution

The workflow selects the existing enabled Mission Conductor (`a1`), Validation (`a6`), QA/QC (`a11`) and specialists with eligible connected tools. It selects agents and tools from the mission requirements and persists narrow assignments without modifying global skills, instructions or tool permissions.

Mission Conductor (`a1`) applies the four [locked foundation documents](governance/mission-conductor/README.md), with a release version pinned on the run. Its execution artifacts are public references to the protected server-side originals, not a newly generated permanent configuration. For each selected sub-agent, TraceGrid calls the configured AxiomForge **`action: final`, `mode: agent`** endpoint and validates distinct `system`, `doctrine`, `spec`, model and generation/application timestamps. Definitions consume the assigned task, mission input, selected skills and that agent's scoped learning. The optional intake `axiomEnabled`/prompt fields do not replace these per-agent definitions.

Artifacts are stored on the run, applied through effective per-run configuration, and consumed by the appropriate cognitive stage. The effective system/doctrine/spec and task participate in task/learning fingerprints; defaults remain intact. Planning considers only real tool/agent pairs. An empty plan may report an explicit blocker instead of inventing a tool. Invalid assignments and invalid arguments produce Failure learning for the responsible agent.

Execution stops explicitly for missing tools, changed grants, unavailable learning, unrepresentable scope, missing approvals, malformed output, or an interrupted dependency. Interactive/dependent browser workflows and persistent-session cleanup are outside this bounded independent-task workflow; planning is instructed to block them. There is no direct provider fallback.

**Translation is not yet enabled in this workflow.** Requests for translated output block explicitly pending a reviewed translation integration and exact agent permission. AnyToSpeech is neither auto-granted nor invoked as a fallback. Original-language instructions remain part of every agent's input.

## Evidence and completion

Provider results first enter the existing immutable invocation/evidence/QA-handoff records, initially pending validation. Input source text, account usage, successful connection checks and generated text cannot substitute for collected evidence.

The validation agent reviews each actual evidence ID and must establish relevance, exact supporting text, a source URL present in the provider response, selected source category coverage and, when requested, a publication timestamp supported by the source. Missing/ambiguous publication metadata blocks date-constrained completion. Evidence above the bounded review size is preserved in the provider record but blocks this workflow rather than being silently truncated into a completed result.

QA/QC consolidates exactly the selected analytical features, excluding export, with actual evidence references, then reviews and packages the result against the collected material and original scope. The Mission Conductor must accept that package. A completed run requires persisted passing QA and Conductor-report cognitive outcomes, the passing review diagnostics, `qa.status: passed`, `reviewedAt`, applied definitions and recorded successful provider invocations. Automated QA is not a guarantee of factual truth; limitations remain in the consolidated output.

Per-stage cognitive outputs/errors remain in TraceGrid's run diagnostics, and method outcomes use the existing isolated learning tables. Administrator execution records show StratSight mission stages, blockers, per-run artifacts, collected result/QA and the related cognitive/provider audits. Machine status returns only the contracted run, not storage tokens, credential values or another agent's learning history.

## Historical receiver verification

The following baseline was verified on 2026-09-23 before the standalone workflow and dynamic mission assignments were added. It is not a current grant or mission count:

- **130 tests passed**, including signature bytes/freshness/pins, browser rejection, body validation, durable concurrent replay protection, caller ownership, no machine administrator authority, actual native storage guards, concurrent learning-scope isolation, per-run definitions, revocations, approvals, recorded provenance, feature/time validation, QA failure and interruption handling.
- Live Preview: unsigned POST → **401**; browser-Origin POST → **403**; `/api/conductor/status` and `/api/runtime` without login → **307** to login. Administrator login and registry inspection still work, with no browser runtime errors.
- Read-only inspection of the real journal: **76 registered tools, 75 available, zero tools with current agent grants, zero conductor missions**. The public verification-key binding, TraceGrid Netlify credential and worker signing key are present. No operational test mission, paid collection, provider grant or sample evidence was inserted.
- The actual StratSight GET `/api/mission` capability bridge was checked at **2026-09-23T17:01:26Z**. It returned **503**: “StratSight’s configured TraceGrid signing key could not be loaded. The secure handoff must be restored before a mission can be submitted. Your intake is preserved.” This is a caller-side signing-key load blocker; no key/binding was changed.
- A further live request with correctly shaped headers and an untrusted test signature returned **503**, “The configured StratSight verification key is invalid.” Safe encoding checks confirmed that the present `STRATSIGHT_PUBLIC_KEY` value cannot be loaded as the required Ed25519 public key. Its value was neither printed nor changed. Key presence alone does not establish readiness.
- The production build passes. Lint has no errors and the existing generated warning. Type checking reports the same four pre-existing platform auth/credentials errors; no new application type errors.

The real signed caller handoff and live mission collection/QA are **not verified end to end**. Provider connectivity does not prove either. Remaining work is to restore a loadable matching Ed25519 key pair through the apps' secure credential bindings (StratSight signer and TraceGrid public verifier), and then verify an authorized real mission with dynamically assigned tools. Permanent per-agent grants are no longer prerequisites. Credential repair is outside this handoff's no-credential-changes scope. Translation and durable long-running orchestration remain separate unimplemented capabilities.
