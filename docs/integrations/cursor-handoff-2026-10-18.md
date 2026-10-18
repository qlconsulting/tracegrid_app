# Cursor handoff — agent orchestration, GRIDLOCK router, live-X (18 Oct 2026)

Context: the model-routing, 2-mandated-connection, per-agent silo-table, and Grok live-X work is committed and locked (latest `db62063`). This note is the bounded task list for Cursor. **Do the "Cursor tasks" below; do not touch anything in "Hard locks" without Quintin's explicit per-diff approval** — those are owner-locked decisions enforced by CI.

## Hard locks — DO NOT change (owner approval required, not Cursor's)

1. **Teable Base API** is slot 1 of every agent's two mandated connections (`TEABLE_BASE_API_SLOT`, `mandatedConnections()` in `lib/tracegrid/agents/governance.ts`). Never remove, rename, or turn it into a collection tool. It is a structural reference connection, not a routed tool.
2. **Per-agent manifest table IDs** (`TEABLE_BASE.agentTables`) and **GRIDLOCK table IDs** (`TEABLE_BASE.gridlock`) are hard-coded. Never repoint an agent at another agent's table or at the shared GRIDLOCK routing tables. Each agent reads only its own siloed manifest table.
3. **Agent brains** (`AGENT_ORCHESTRATION[*].brain`): a1/a2/a7/a10/a11 = `anthropic`, a3/a4/a5 = `xai`, a6/a8/a9/a12 = `google`. Do not change provider assignments.
4. **Axiom Forge generation is unchanged.** The per-agent manifest directive is appended *after* Axiom Forge via `agentManifestDirective()` (wired in `lib/tracegrid/conductor/clients.ts`). Do not fold it into Axiom Forge.
5. **Grok live-X encoding** (`xaiLiveSearchParameters()` + the `xaiClient` injection in `lib/tracegrid/agents/provider-clients.ts`) and the **feature→provider map** (`lib/tracegrid/feature-model.ts`). The Teable AI proxy is the logged backup; no silent provider swaps.
6. **The CI determinism suites** in `.github/workflows/governance-locks.yml`: `tracegrid-agent-governance`, `tracegrid-gridlock-manifest-enforcement`, `tracegrid-xai-live-search`. Keep them green; don't weaken them.

## Cursor tasks

### 1. Set each agent's Primary tool (the 2nd mandated connection)
In `AGENT_ORCHESTRATION` (`lib/tracegrid/agents/governance.ts`), set `primary` for the agents that are still `empty()`: **a1, a2, a4, a6, a11**. Use `slot('<provider-id>', '<Label>')`. a4 (Public Social Monitoring) in particular needs a real social-collection primary. Already set (adjust only if needed): a3=`rtrvr-mcp`, a5=`keenable-mcp`, a7=`tracetify-mcp`, a8=`miromiro-mcp`, a9=`tavily-mcp`, a10=`tavily-mcp`, a12=`tavily-mcp`.
- Keep the invariant: **exactly one primary + the Teable Base API = 2 mandated connections.** Don't add a second collection slot.
- When you change a primary, update the matching assertions in `tests/tracegrid-agent-governance.test.ts` — e.g. `baselineProviderIds('a4')` currently asserts `[]`, and `a7.primary.providerId` asserts `'tracetify-mcp'`. Run `node --conditions=react-server --import tsx --test tests/tracegrid-agent-governance.test.ts` green.

### 2. Cloudflare secrets
Set `ANTHROPIC_API_KEY` and `XAI_API_KEY` (interactively / dashboard — never in the repo). Optional: `XAI_MODEL=grok-4.7` to run live-X on the newer Grok; `XAI_LIVE_SEARCH_MODE` (default `on`) / `XAI_LIVE_SEARCH_MAX`. See `docs/integrations/model-provider-keys.md`.

### 3. GRIDLOCK router — resolve + enforce through the new tables
Wire the live router to RESOLVE each dispatch through the seeded GRIDLOCK tables (intake input → capability → eligible agents → enabling tools) and ENFORCE it with the primitive already built in `lib/tracegrid/gridlock/manifest-enforcement.ts`:
- `enforceAgentManifest(manifest, proposedToolIds)` → Base API leads, primary second, only allow-listed variable tools, capped at 10, **fail-closed** when no allow list is loaded.
- `mandatedConnectionIds(agentId)` and `connectionsSatisfyMandate(toolIds)` for the dispatch check.
- Keep the locked rule: **no agent reads Teable mid-run** — the router enforces the manifest; the agent does not fetch its own table during execution.

### 4. Learning-code repoint + table cleanup
Repoint Success/Failure learning writes to **each agent's own manifest table** (Record Kind = `Success` / `Failure`). Then delete the 24 old standalone Success/Failure tables and the 89 empty OSR tables. (Learning was disabled during dev and is now re-enabled; this is the paired code+table change, so do them together.)

### 5. Teable sync automations
Add automations that keep the GRIDLOCK tables (Capabilities / Agents / Tools) current as tools and agents change, so the single source of truth doesn't drift from the code.

### 6. Pre-existing routing drift (unrelated to the above)
`tests/tracegrid-routing-providers.test.ts` fails on clean `main`: `data/routing/*.json` is out of sync with `routingProviders()`. After confirming the `provider-catalog.ts` / `data/routing/tool-catalog.json` changes are intended, run `pnpm routing:providers` to regenerate and commit the JSON.

## Optional (Claude can do instead — say the word)
Thread each mission's `searchScope` date window + X handle targets into the Grok Live Search scope per run (via the `xaiSearch` arg already on `providerReasoningClient`), instead of the current uniform broad live-X default.

## What's already done (reference)
Agent brains a1/a2/a10 → Anthropic (`72376a9`); feature routing for IDA/Entity/Social/Writing Studio/Grid news (`dc13d59`, `5ebd444`, `f0af66f`); Grok live-X + CI lock of the determinism suites (`db62063`); country-table consolidation (295 Country Files, 0 mismatches, old DR/OS/IE families deleted).
