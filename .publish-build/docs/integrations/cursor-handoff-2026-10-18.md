# Cursor handoff — model routing, GRIDLOCK, live-X, intake (18 Oct 2026)

Comprehensive, bounded task list for Cursor. Latest `main` is `9febfe3`. **Do the "Cursor tasks"; do not change anything under "Hard locks" without Quintin's explicit per-diff approval** — those are owner-locked and CI/fingerprint enforced.

## Secrets to set in Cloudflare (encrypted store; never in the repo)

| Env var | Required? | Used by |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | **Required** | Agent brains a1/a2/a7/a10/a11; Information Domain Analysis; Writing Studio |
| `XAI_API_KEY` | **Required** | Agent brains a3/a4/a5; Entity Search; Social Research; Grid news; **Grok live-X (Live Search)** |
| `GEMINI_API_KEY` | **Required** | Agent brains a6/a8/a9/a12; Grid media studio; **intake SOURCE REVIEW (direct Gemini, Teable fallback) — new in `9febfe3`** |
| `TEABLE_AI_API_KEY` (+ `TEABLE_AI_API_BASE_URL`) | Already set | Default system AI everywhere; Mission Intake request review/cues; the logged backup for every non-Teable surface |
| Qolaba key | Already set | Intake request review / cue preview (Gemini via Qolaba) |
| `XAI_MODEL` | Optional | Override xAI model (default `grok-4`; set `grok-4.7` for live-X on the newer Grok) |
| `XAI_LIVE_SEARCH_MODE` | Optional | `on` (default) / `auto` / `off` — disables live-X globally without code change |
| `XAI_LIVE_SEARCH_MAX` | Optional | Cap X results per Live Search call (1–50) |
| `GEMINI_FALLBACK_FAST_MODEL` | Optional | Override the Gemini model (default `gemini-3.8-flash`) |

Set with `wrangler secret put <NAME>` or the dashboard (Workers & Pages → project → Settings → Variables and Secrets → **Secret**, encrypted). A missing required key makes its surfaces fail safe (send nothing / fall back), never a silent wrong-provider call. Redeploy after setting. Full reference: `docs/integrations/model-provider-keys.md`.

## Hard locks — DO NOT change without Quintin's per-diff approval

1. **Teable Base API** = slot 1 of every agent's two mandated connections (`TEABLE_BASE_API_SLOT`, `mandatedConnections()` in `lib/tracegrid/agents/governance.ts`). Structural reference connection, never a collection tool.
2. **Per-agent manifest table IDs** (`TEABLE_BASE.agentTables`) and **GRIDLOCK table IDs** (`TEABLE_BASE.gridlock`). Never repoint an agent at another's table or the shared GRIDLOCK tables. Each agent reads only its own siloed manifest table.
3. **Agent brains** (`AGENT_ORCHESTRATION[*].brain`): a1/a2/a7/a10/a11 = `anthropic`, a3/a4/a5 = `xai`, a6/a8/a9/a12 = `google`.
4. **Axiom Forge generation** is unchanged; the per-agent manifest directive is appended *after* it via `agentManifestDirective()` (in `conductor/clients.ts`). Do not fold it into Axiom Forge.
5. **Grok live-X**: `xaiLiveSearchParameters()` + the `xaiClient` injection (`provider-clients.ts`), the per-run scope mapper `missionXaiLiveSearch()` (`conductor/live-search-scope.ts`), and the `feature→provider` map (`feature-model.ts`). Teable is the logged backup; no silent provider swaps.
6. **Intake source review → direct Gemini** (`ai.ts`, intake `'source'` channel) with Teable fallback — governed by `docs/governance/intake-ingestion-lock.md`. Request review/cue preview stay Gemini-via-Qolaba→Teable.
7. **Lock suites/fingerprints**: `.github/workflows/governance-locks.yml` runs `tracegrid-agent-governance`, `tracegrid-gridlock-manifest-enforcement`, `tracegrid-xai-live-search`; the mission-specification-lock and intake-ingestion-lock fingerprints. Keep them green; don't weaken them.

## Cursor tasks

### 1. Set each agent's Primary tool (the 2nd mandated connection)
In `AGENT_ORCHESTRATION` (`governance.ts`), set `primary` for the agents still `empty()`: **a1, a2, a4, a6, a11** — `slot('<provider-id>', '<Label>')`. a4 (Public Social Monitoring) needs a real social-collection primary. Already set (adjust only if needed): a3=`rtrvr-mcp`, a5=`keenable-mcp`, a7=`tracetify-mcp`, a8=`miromiro-mcp`, a9=`tavily-mcp`, a10=`tavily-mcp`, a12=`tavily-mcp`.
- Keep the invariant: **exactly one primary + the Teable Base API = 2 mandated connections.** No second collection slot.
- When you change a primary, update the matching assertions in `tests/tracegrid-agent-governance.test.ts` (e.g. `baselineProviderIds('a4')` asserts `[]`; `a7.primary.providerId` asserts `'tracetify-mcp'`) and run it green.

### 2. Cloudflare secrets
Set `ANTHROPIC_API_KEY`, `XAI_API_KEY`, and `GEMINI_API_KEY` (the last now also powers intake source review), plus any optional knobs above. See the table and `model-provider-keys.md`.

### 3. GRIDLOCK router — resolve + enforce through the tables
Wire the live router to RESOLVE each dispatch through the seeded GRIDLOCK tables (intake input → capability → eligible agents → enabling tools) and ENFORCE it with `lib/tracegrid/gridlock/manifest-enforcement.ts`:
- `enforceAgentManifest(manifest, proposedToolIds)` → Base API leads, primary second, only allow-listed variable tools, cap 10, **fail-closed** when no allow list is loaded.
- `mandatedConnectionIds(agentId)` / `connectionsSatisfyMandate(toolIds)` for the dispatch check.
- Locked rule: **no agent reads Teable mid-run** — the router enforces the manifest.

### 4. Learning-code repoint + table cleanup
Repoint Success/Failure learning writes to **each agent's own manifest table** (Record Kind = `Success`/`Failure`), then delete the 24 old standalone Success/Failure tables and the 89 empty OSR tables. Paired code+table change — do them together.

### 5. Teable sync automations
Add automations that keep the GRIDLOCK Capabilities/Agents/Tools tables current as tools/agents change.

### 6. Pre-existing issues (unrelated to the above; don't mask them)
- `tests/tracegrid-routing-providers.test.ts` fails on clean `main` (stale `data/routing/*.json`). After confirming `provider-catalog.ts` / `data/routing/tool-catalog.json` changes are intended, run `pnpm routing:providers` and commit.
- 8 pre-existing failures in `tests/tracegrid-conductor.test.ts` on clean `main` (agent Failure-learning on malformed args; planning start-guard resume `blocked` vs `planning`; replica/tool-exhaustion handoff; storage-error gap). Quintin and Claude are triaging these one cluster at a time — **do not "fix" by weakening governed execution behavior.**

## Already done (reference)
- a1/a2/a10 brains → Anthropic (`72376a9`, locked).
- Feature routing: IDA→Claude, Entity/Social→Grok, Writing Studio→Claude, Grid news→Grok (`dc13d59`, `5ebd444`, `f0af66f`).
- Grok live-X (Live Search) on every xAI surface + determinism suites locked in CI (`db62063`).
- Per-run Grok live-X scope from the mission (date window + X handle targets) (`64d16da`).
- Intake source review → direct Gemini, Teable backup, lock ritual done (`9febfe3`).
- Country-table consolidation: 295 Country Files, 0 mismatches, old DR/OS/IE families deleted.

## Axiom Forge tailoring + GRIDLOCK in the analyst/writing features (owner direction 2026-10-18)

**Full plan: `docs/integrations/gridlock-dynamic-dispatch-plan-2026-10-18.md` — read it; it supersedes the summary here and is PENDING your GRIDLOCK table-resolution rewrite (task 3) + the owner's answers to its open questions.**

Evolved requirement: GRIDLOCK must **dynamically identify the agents + tools needed** for each feature (Information Domain Analysis, Entity Research, Social Research, Writing Studio) — the features must NOT pre-designate agents — and the Mission Conductor dispatches them, exactly as Mission Intake does. Each dispatched agent is then **Axiom Forge-tailored** from the tab inputs.

**Phase 1 (Axiom Forge tailoring) is DONE (Claude, commits `1df720e` + `870b3b4`):** all four features now tailor their agent(s) per run via `runOrganicAxiom` with a deterministic local fallback, keeping their assigned models (IDA/Writing→Claude, Entity/Social→Grok). **Phase 2 (GRIDLOCK dynamic identification + Conductor dispatch) is PENDING your GRIDLOCK table-resolution rewrite (task 3)** and the plan's open questions — that is where pre-designation is replaced. The only difference between features is the per-tab inputs. The system LLMs and agent brains are already encoded (`feature-model.ts`; `AGENT_ORCHESTRATION`), so this is NOT a model-wiring change — only the Axiom Forge tailoring + GRIDLOCK-resolution layer.

**Guardrail: GRIDLOCK is a router, NOT an agent. GRIDLOCK is NEVER Axiom-Forge-tailored.** It resolves (input → medium → capability → eligible agents → enabling tools); the resolved agents are what get tailored.

Current state (verified):
- Mission execution (a1–a12): Axiom-Forge-tailored. ✅
- Information Domain Analysis: tailored — `analyst/information-domain/expert.ts` (`prepareExpertAgent`→`runOrganicAxiom('final','agent',expertAgentState(request))`, local fallback), applied in `service.ts`. ✅ (GRIDLOCK resolution: to add.)
- Entity Research / Entity Search: tailored — `analyst/entity-search/expert.ts`. ✅ (GRIDLOCK resolution: to add.)
- Social Research: ❌ NOT tailored — static `ROLE`/`SELECT_SYSTEM`/`AUDIT_SYSTEM`/`EVIDENCE_SYSTEM` strings via `structuredCall`→`withFeatureModel('social-research')`. **Gap.**
- Writing Studio: ❌ NOT tailored — `vendor/writing-studio/lib/managed-ai.ts` (client-profile/governance wrappers only). **Gap.**
- Grid and Mission Intake: not in this requirement.

Mechanism (reuse what exists): GRIDLOCK resolution is `gridlock/gateway.ts` `resolveIntake`/`resolveIntakeWithHistory` and `planner.ts` `routeMission` (already used by the conductor). Each feature maps its tab inputs → a GRIDLOCK intake shape → resolve inputs/mediums/capabilities/agents/tools → feed that into a per-feature `expertAgentState(<tab inputs + resolution>)` → `prepareExpertAgent` → `runOrganicAxiom('final','agent',…)` (Teable organic generator) with a deterministic local fallback → apply the generated system/doctrine/spec to the feature's existing model call (reasoning on its assigned LLM). Respects `agent-specialization-lock`/`analyst-specialization`. Per-tab inputs: IDA (region/country/subject/purpose/facets…), Entity Research (entity/records scope), Social Research (platform, query/url, mode, depth, analyst roles a9/a10/a12), Writing Studio (writing task, audience, format, client profile).
