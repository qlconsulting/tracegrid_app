# Agent skills

TraceGrid includes Notte, Refract, Human Touch, Client Flow and Noah Kagan. **Governing skills (Refract and Human Touch) are assigned by agent role.** Collection agents — Browser Collector (a3), Signal Monitor (a4), Entity Discovery (a5), Entity Research (a7) and Artifact Extraction (a8) — run with **no governing skill**, so gathering and extraction stay faithful to the raw evidence. The **Mission Conductor (a1) always runs both Refract and Human Touch**, because it never collects: it interacts with users and authors and edits reports. **Every other agent always runs Refract** for its planning, validation and analysis. The server adds this guidance automatically, even when saved defaults or mission overrides are empty or predate this policy. The other skills and existing custom skills remain selectable. Skills do not grant tool access.

## Assigning skills

1. Open **Admin → Integrations → select an agent → Agent Skills**. The agent's required governing skills are checked and labeled **Always active** — none for a collection agent, Refract and Human Touch for the Mission Conductor, Refract for every other agent — and governing skills appear **Off for collection** on a collection agent. Select additional built-in skills and click **Save skills** to set that agent's optional defaults.
2. In **Admin → Integrations → Mission Conductor · Agent skills**, select an agent and choose additional skills for the current mission draft. **Save Draft** persists these choices without an AI request. Mission controls remain locked while a mission is active.
3. **Use agent defaults** removes that agent's mission override. An explicit empty override removes optional built-in skills for that mission; the agent's required governing skills remain active (and a collection agent still receives none). Changing one agent's optional skills does not change another.
4. Generate the collection plan after the mission is ready. The conductor receives the selected skill roster and may recommend those skills for individual requirements. The server rejects suggested skill IDs that were not selected for the suggested agent. This is a plan for review, not automatic execution.

Skill assignments belong to the saved mission specification when a plan is saved. Changing the intake draft does not rewrite an already saved mission or previous execution records. Inherited defaults resolve when work runs; explicit mission overrides stay fixed until edited.

## Instructions and source material

| Skill | Intended use |
| --- | --- |
| Notte | Backup browser collection after rtrvr, and pages that need a proxy or are hard to navigate |
| Refract | Varied approaches, planning alternatives and hypotheses |
| Human Touch | Faithful prose editing and evidence-grounded briefings |
| Client Flow | Public prospect research with source proof and deduplication |
| Noah Kagan | Business validation, customer evidence and a clear next action |

`lib/tracegrid/skills.ts` contains versioned execution guidance adapted to TraceGrid. `lib/tracegrid/skill-sources.json` preserves the original SKILL.md documents and Markdown references, with SHA-256 checksums. The authenticated **Read instructions** dialog offers both execution guidance and source documents. Original shell commands and reference scripts are documentation; selecting a skill does not create a shell tool.

The original Notte source is `https://notte.cc/SKILL.md`. The other four sources are the project-installed skills. The source snapshots were captured on 2026-09-23. Curated guidance is supplied to cognitive runs; source documents are available for review rather than automatically adding every reference to each model request.

## Execution and learning

The server resolves the agent's required governing skills plus its selected optional built-in instructions. Mission overrides replace optional defaults for that agent; they cannot remove an agent's required governing skills, add a governing skill to a collection agent, or remove Human Touch from the Mission Conductor. The same resolver supplies native and signed-bridge missions, agent specification generation, collection argument preparation, validation, consolidation, QA, intake review and briefing generation; because collection argument preparation runs as a collection agent, it carries no governing skill. Agent/tool configuration fingerprints also include the required guidance. Selected custom skills remain active; unassigned custom details and the unsaved custom draft are excluded from model context. The client cannot submit replacement built-in instructions.

The required governing skills supplement the locked Conductor foundation and never change it. The policy applies when execution context is resolved, so existing and future agents are covered without rewriting saved preferences or historical outcomes. A deterministic provider API call still executes its exact approved arguments; the skill guides the agent's reasoning and preparation, not a second provider operation. Supplying instructions establishes required runtime guidance, not a claim that hidden model deliberation has been observed.

Resolved instructions and their versions contribute to configuration fingerprints, learning methodology keys and task revision checks. Changing a mission's selected skills invalidates an older task reservation. Cognitive execution still reads Success and Failure before running, with no bypass or disable switch. Specialists do not receive another agent's skill instructions or learning. The conductor receives roster names and skill descriptions for assignment planning, alongside its existing oversight review.

Connections, exact tool grants, task approval, argument validation, credential isolation, execution audits and paid-operation reconciliation remain separate requirements. No scheduler, outreach operation or new collection task was added. Planning and briefing generation still use Teable credits.

## Notte setup and verification

The app is TypeScript and uses the existing official `@modelcontextprotocol/sdk` client with its signed Netlify transport for Notte MCP. It does not need a Python virtual environment or a second direct-REST SDK/credential path. The official TypeScript `notte-sdk` README was reviewed for compatibility; it was not added as an unused dependency.

The official Linux AMD64 Notte CLI **v0.0.48** was installed in the coding sandbox and its release SHA-256 checksum verified. Homebrew was unavailable. CLI installation is a development-environment operation, not an application runtime dependency.

On **2026-09-23 at 16:09 UTC**, an explicitly authorized setup check through `https://api.notte.cc/mcp/`, authenticated with the Notte key:

- Started one browser with a two-minute maximum duration and one-minute idle timeout, with no proxy, profile persistence or authentication wait.
- Listed browser sessions and found the returned browser ID, `1416a42f-8b2b-475c-a7fb-4e7438ed8cbc`.
- Stopped that exact browser in cleanup. No website task, account mutation or outreach was performed.

The separate command `notte sessions list` reports that it needs `notte auth login` or `NOTTE_API_KEY`. The CLI is **not locally authenticated**: the existing key is intentionally retained in Netlify. Session verification used the functioning authenticated MCP connection; it is not claimed as a successful standalone CLI command. No provider key was exported, persisted locally or shown in chat.

## Verification

Required-Refract verification on 2026-09-24:

- **211 regression tests passed.** Checks cover all twelve agents in both mission and intake/preparation cognitive runs, legacy defaults, explicit empty overrides, forged instructions, future agent IDs, duplicate prevention, retained optional/custom skills, unchanged grants, and mandatory learning. The conductor tests check Refract at every modeled stage in both native and signed-bridge execution.
- **Controlled browser checks passed** for all twelve agents: Refract checked and disabled, additional selections and default inheritance, draft/default save and reload, active-mission locks, and desktop/mobile layouts. No browser errors or live operational writes.
- **Production build and targeted lint passed.** Type checking reports only the four pre-existing platform auth/credentials errors; no new application errors.
- Verification used controlled model/provider responses and journals. No live generation, provider operation or mission replay was needed for this policy change.

Historical initial skill-library verification (2026-09-23):

- `pnpm test:tracegrid`: **109 passing tests**, including skill validation, stored defaults, mission overrides, clearing/inheritance, scope isolation, rejected invented assignments, mandatory learning and invalidated task reservations.
- Browser checks: all five cards, actual source-document loading, saved defaults, mission draft save/reload, per-agent selection, reset to defaults and 390px layout. Previous selections were restored afterward; grants and invocation counts were unchanged.
- Production build passes. Lint has no errors and one existing generated warning. Type checking reports only the four pre-existing platform auth/credentials issues, with no new application errors.
