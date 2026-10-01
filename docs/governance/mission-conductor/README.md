# Mission Conductor governed articles

**2026-09-30 owner amendment:** [Per-mission Axiom Forge specifications](../mission-specification-lock.md) adds an explicit standard/manual choice before new mission preparation. Standard retains the foundation described here. The manual path applies the owner's accepted mission-specific outputs and copies the owner's selections to specialists, with only Primary Objective, Deliverable Specifics and Capabilities tailored. This is an authorized per-mission exception to automatic foundation application; the permanent packages, administrator controls, verified methodology and execution safeguards remain unchanged. The original archive below is historical source material and is not rewritten by this amendment.

**2026-09-30 continuity amendment:** the same [owner-approved boundary](../mission-specification-lock.md) now covers concise conceptual plans, the selected collector/monitor/discovery group starting before downstream preparation, and approved mission steps scheduled independently of the mission page. The host background function and production schedule use the existing durable reservations and original owner/workspace. A read-only Mission Conductor conversation explains saved scope and progress. This changes execution scheduling and presentation, not the archived foundation documents.

Reviewed in full and imported on 2026-09-23 at the user's request. All five uploaded Markdown documents are preserved byte-for-byte under `v1/`. Their combined original size is 143,083 bytes. No source wording has been rewritten or summarized in place.

| Original attachment | Stored identifier | Role |
| --- | --- | --- |
| Pasted text.md | [mission_conductor_system_prompt](v1/mission_conductor_system_prompt.md) | Stable Conductor identity and operating instructions |
| Pasted text (1).md | [mission_conductor_behavioral_doctrine](v1/mission_conductor_behavioral_doctrine.md) | Stable leadership, judgment and management behavior |
| Pasted text (2).md | [mission_conductor_agent_specification](v1/mission_conductor_agent_specification.md) | Mission-independent role, responsibilities and boundaries |
| Pasted text (3).md | [axiom_forge_methodology_rag](v1/axiom_forge_methodology_rag.md) | Governing methodology, including the cumulative 15-layer framework |
| Pasted text (4).md | [mission_conductor_implementation_requirements](v1/mission_conductor_implementation_requirements.md) | Implementation requirements and acceptance reference; not an agent instruction document |

## Review findings and interpretation

The documents consistently require capability-based selection, the smallest reliable architecture, evidence and provenance, honest confidence, human authority, task-scoped retrieval, mandatory review, and bounded tool permissions. Tool availability does not grant execution permission. Historical success is not current validation; a historical failure may be reconsidered when the changed conditions and revised approach are documented.

The implementation reference resolves the broad phrase “every selected agent” in the earlier documents: the Conductor's four foundations remain stable, while **sub-agents** receive mission-specific AxiomForge configurations. Ordinary mission execution must not generate a replacement permanent Conductor prompt, doctrine, specification or methodology RAG.

Conditional findings and “Conditional Pass” are described in the articles. The current runtime's completed state still requires passed independent QA and actual invocation-backed evidence. Storing these documents does not loosen that release gate or implement a new conditional-completion state.

The methodology document is governing reference knowledge, not mission evidence and not proof of an available tool. The fifth document is an implementation specification, not proof that all its requirements have been delivered. Neither creates new tool grants, authorizes writes or unknown effects, installs Cloudfilt, nor enables unsupported integrations.

## Storage and application

The canonical runtime package is `lib/tracegrid/governance/packages/v1.json`. It contains five separated components with original filenames, original UTF-8 text, byte lengths and SHA-256 digests. It records the initiating administrator, import timestamp and user-requested reason. The release's complete JSON digest is pinned in the server-only `foundation.ts` release registry. Both the release and individual document checksums are verified before use; missing, unsupported or modified content fails closed. The Markdown archive remains available for source review, and tests compare it to the canonical package.

The four governing components load automatically for Conductor cognitive execution, including native missions, signed machine missions and the plan-only path. They override any saved supplemental replacement for the foundation fields. Full texts remain in the protected server context. Sub-agents do not receive this foundation package by default, and the implementation reference is not injected into agent context.

New mission records pin the release version. Records created before the initial installation use version 1 when next explicitly advanced; they do not follow future active releases automatically. Historical artifacts are retained as historical records. No existing mission is started, reopened, resumed or replayed by this import.

The Conductor's foundation-application stage records its actual outcome as pending learning; like every mission stage it reads no learning, and the outcome is saved when the mission ends. It makes no AxiomForge generation call. Execution responses contain document references and checksums instead of foundation bodies; model execution resolves the complete approved documents on the server. Model calls continue to use Teable credits.

Admin → Integrations shows the locked package, original text, downloads, checksums and release history. `/api/conductor-foundation` requires the existing authenticated administrator identity and returns `private, no-store`. It has no write route. Individual `a1` RAG, specification, prompt and behavioral-document edits are rejected by the configuration store. Skill and learning controls retain their existing boundaries.

## Administrator release procedure

1. Authenticate as an authorized application administrator with application-edit access.
2. Review the complete proposed documents and the reason for changing the foundation.
3. Add a new archive and canonical package version. Preserve all earlier approved versions.
4. Record the actual administrator, timestamp, reason, source names, byte counts and individual document digests.
5. Add the complete package digest to the server release registry and explicitly select the active version. Do not overwrite the old package in place.
6. Run integrity, access-control, runtime and interface checks; commit the complete release together. Publication is a separate authorized action.

Rollback selects an earlier retained release for new executions. In-flight missions retain their pinned version; changing that pin is not an ordinary mission operation. Protection depends on the application's source/deployment access controls as well as the runtime checks; no claim of external write-once storage is made.

## Requirements retained for continued implementation

The foundation and its administrator inspection are implemented here. The reference's broader requirements remain subject to separate implementation and verification, particularly:

- Approved native missions now have saved server-driven continuation, background execution and a production recovery schedule. Deployment and live long-running mission verification remain separate from local verification. Broader dependency orchestration, automatic recovery of confirmed failures and advanced suspension/rework still require their own implementation and authorization; unknown external outcomes are never replayed.
- Incremental validated promotion across evidence, entities, relationships, reports and every related view, with prior values, provenance, report versions and synchronized confidence updates.
- Separately structured, provenance-preserving RAG packages for each sub-agent and complete mission-specific artifact/handoff contracts beyond the existing system/doctrine/spec fields.
- Explicit calibrated confidence/release states, including the distinction between preliminary, conditional and final outcomes, without invented numerical scores.
- Configuration-driven deployment/degraded modes and approved reconciliation when Teable is unavailable. Unavailable runtime storage currently blocks execution. Unavailable learning storage does not; post-mission learning records the failure for a retry.
- Cloudfilt controls only where actually configured, plus any additional source and input capabilities after access and tool contracts are verified.

The broader standalone mission work also retains its known external blockers. An authenticated AxiomForge endpoint check previously succeeded, but its Preview later expired; this document import does not establish that live provider collection or a reviewed final mission has succeeded.

## Active release

Version 1 is the active release. New missions load the comprehensive Mission Conductor system prompt, including runtime configuration, retrieval context, tool selection, and agent-artifact tasking. Version 2 remains in the registry with the shorter field-specific prompt. Missions already pinned to version 2 keep that prompt. The Prompt Generator remains a separate intake workflow and must not silently change the objective, priority, time window, time zone, Collection Focus, confidence threshold, requested outputs, or authorization boundaries.

## Verification for version 1

- Full TraceGrid suite: 156 tests passed, including 42 Conductor tests. New checks cover original-byte preservation, release/document integrity, unavailable pinned versions, administrator access, forbidden partial edits, stable Conductor configuration, mandatory learning and omission of protected foundation bodies from execution responses.
- Production build passed. Protected foundation bodies were absent from production browser JavaScript.
- Lint: zero errors; one existing generated inspector warning.
- TypeScript: the same four pre-existing platform auth/credential errors; no new errors.
- Browser verification was attempted but the platform-managed Preview stopped responding on port 3000. The new Admin panel's visual layout and browser download have not been verified live. No mission or provider operation was started by this import.
