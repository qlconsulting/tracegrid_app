# Selectable agent skills

TraceGrid includes Notte, Refract, Human Touch, Client Flow and Noah Kagan as a default library. They are available to every configured agent, with no initial selections or automatic tool grants. Existing custom skills remain editable.

## Assigning skills

1. Open **Admin → Integrations → select an agent → Agent Skills**. Select built-in skills and click **Save skills** to set that agent's defaults.
2. Open **Missions → Mission Conductor · Agent skills**. Select an agent and choose the skills needed for the current mission. **Save Draft** persists these choices without an AI request.
3. **Use agent defaults** removes that agent's mission override. An explicit empty selection means no built-in skills for that agent on this mission. Changing one agent does not change another.
4. Generate the collection plan after the mission is ready. The conductor receives the selected skill roster and may recommend those skills for individual requirements. The server rejects suggested skill IDs that were not selected for the suggested agent. This is a plan for review, not automatic execution.

Skill assignments belong to the saved mission specification when a plan is saved. Changing the intake draft does not rewrite an already saved mission or previous execution records. Inherited defaults resolve when work runs; explicit mission overrides stay fixed until edited.

## Instructions and source material

| Skill | Intended use |
| --- | --- |
| Notte | Authorized browser collection, inspection and extraction |
| Refract | Varied approaches, planning alternatives and hypotheses |
| Human Touch | Faithful prose editing and evidence-grounded briefings |
| Client Flow | Public prospect research with source proof and deduplication |
| Noah Kagan | Business validation, customer evidence and a clear next action |

`lib/tracegrid/skills.ts` contains versioned execution guidance adapted to TraceGrid. `lib/tracegrid/skill-sources.json` preserves the original SKILL.md documents and Markdown references, with SHA-256 checksums. The authenticated **Read instructions** dialog offers both execution guidance and source documents. Original shell commands and reference scripts are documentation; selecting a skill does not create a shell tool.

The original Notte source is `https://notte.cc/SKILL.md`. The other four sources are the project-installed skills. The source snapshots were captured on 2026-09-23. Curated guidance is supplied to cognitive runs; source documents are available for review rather than automatically adding every reference to each model request.

## Execution and learning

The server resolves only the current agent's selected built-in instructions. Mission overrides replace built-in defaults for that agent. Selected custom skills remain active; unassigned custom details and the unsaved custom draft are excluded from model context. The client cannot submit replacement built-in instructions.

Resolved instructions and their versions contribute to configuration fingerprints, learning methodology keys and task revision checks. Changing a mission's selected skills invalidates an older task reservation. Cognitive execution still reads Success and Failure before running, with no bypass or disable switch. Specialists do not receive another agent's skill instructions or learning. The conductor receives roster names and skill descriptions for assignment planning, alongside its existing oversight review.

Connections, exact tool grants, task approval, argument validation, credential isolation, execution audits and paid-operation reconciliation remain separate requirements. No scheduler, outreach operation or new collection task was added. Planning and briefing generation still use Teable credits.

## Notte setup and verification

The app is TypeScript and uses the existing official `@modelcontextprotocol/sdk` client with its signed Netlify transport for Notte MCP. It does not need a Python virtual environment or a second direct-REST SDK/credential path. The official TypeScript `notte-sdk` README was reviewed for compatibility; it was not added as an unused dependency.

The official Linux AMD64 Notte CLI **v0.0.48** was installed in the coding sandbox and its release SHA-256 checksum verified. Homebrew was unavailable. CLI installation is a development-environment operation, not an application runtime dependency.

On **2026-09-23 at 16:09 UTC**, an explicitly authorized setup check through `https://api.notte.cc/mcp/`, authenticated by the deployed strats-sight worker:

- Started one browser with a two-minute maximum duration and one-minute idle timeout, with no proxy, profile persistence or authentication wait.
- Listed browser sessions and found the returned browser ID, `1416a42f-8b2b-475c-a7fb-4e7438ed8cbc`.
- Stopped that exact browser in cleanup. No website task, account mutation or outreach was performed.

The separate command `notte sessions list` reports that it needs `notte auth login` or `NOTTE_API_KEY`. The CLI is **not locally authenticated**: the existing key is intentionally retained in Netlify. Session verification used the functioning authenticated MCP connection; it is not claimed as a successful standalone CLI command. No provider key was exported, persisted locally or shown in chat.

## Verification

- `pnpm test:tracegrid`: **109 passing tests**, including skill validation, stored defaults, mission overrides, clearing/inheritance, scope isolation, rejected invented assignments, mandatory learning and invalidated task reservations.
- Browser checks: all five cards, actual source-document loading, saved defaults, mission draft save/reload, per-agent selection, reset to defaults and 390px layout. Previous selections were restored afterward; grants and invocation counts were unchanged.
- Production build passes. Lint has no errors and one existing generated warning. Type checking reports only the four pre-existing platform auth/credentials issues, with no new application errors.
