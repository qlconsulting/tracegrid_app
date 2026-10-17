# System-embedding candidates — next phase (input→API bindings)

Status: proposal, owner-directed 2026-10-16. Companion to `claude/system-embedded-apis-and-cil-spec.md` (what is already built; lives in the TraceGrid claude.ai Project). This doc is the "what to system-embed next" picture: the inputs across the app whose binding to a single API is deterministic enough to fire without an agent choosing a tool, so agents reason only on open-ended work. Owner decisions from the 2026-10-16 session are marked **[decided]**; everything else is proposal. (Mirrored into the repo from the TraceGrid Project doc of the same name.)

> Coordination note: a parallel provider-removal change (16 providers) edits the same routing-core files (`agent-contracts.ts`, `gridlock/source-scope.ts`, `tool-map.ts`, `provider-catalog.ts`). Build the source-scope change in this doc **after** that removal lands, and re-verify interdependencies against the updated tree.

## The test every binding must pass

1. **The input type names the API** — no "which tool" judgment.
2. **The call is mechanical** — arguments fall out of the input.
3. **One provider does that job** (or an ordered chain) — not a field of competing tools.
4. **Read-only / idempotent** — rides the base-call evidence path, never the write-approval path.

"Analyze the narratives," "recommend actions," "draft the memo" fail (1) and (2) — reasoning stays with the agents.

## Already bound (do not re-propose)

Translator → Google Translate; Sentiment tool → GRIDICON/VADER; Fact-checker → Google Fact Check; People/business → LeadOcean; Intake media/image → TubeOnAI / AltGen; Intake entity targets → LeadOcean; CIL (deliverable doctrine / PMESII / Command Source Reference) → the Teable base.

## Encoded verbs — in-mission, reuse existing clients

Promote capabilities the agent currently *picks* into verbs that fire on an input signal. All read-only, via the base-call evidence path (`base:<provider>`), producing validated source-linked evidence — never a raw fetch.
1. **Foreign-language text → translate** (Google Translate).
2. **A discrete claim → fact-check** (Google Fact Check).
3. **Text needing a score → GRIDICON sentiment**.
4. **A known URL → read it** — native scrape → bounded reader, Scrape Creators as the social fallback.

## Source Scope + Keyword Search — the routing table

At intake the user hand-selects the platforms (Source Scope) and the query (Keyword Search), so the agent has nothing to decide. `missionQuery` already assembles `keywords + targets` into one query string; today the agent only picks which server runs it. Binding = a routing table keyed on the user's own selection. Billed calls fire at start-of-execution after commit; intake only records the selection.

**Tier 1 — social platforms → Scrape Creators (`scrapecreators-mcp`).** 13 platforms with SC endpoints already in `lib/tracegrid/agents/scrape-creators-operations.ts`: Facebook, Instagram, X, Threads, Bluesky, TikTok, YouTube, LinkedIn, Reddit, Snapchat, Pinterest, Twitch, Telegram. YouTube additionally → TubeOnAI for transcripts (already bound). (SC also covers Kick, Kwai, Rumble, SoundCloud, Spotify — not currently exposed; later.)
- **LinkedIn only — second provider behind SC: Reach MCP [decided] (the one new integration).** Chain: Scrape Creators → Reach MCP (`https://app.reachmcp.com/mcp`, docs `https://app.reachmcp.com/scalar`) → hand back to agents. LinkedIn-scoped. MCP connection not yet added. Encode as the LinkedIn fallback, not an agent-catalog tool; pull its operations + auth from the Scalar docs when wiring (JS SPA, not server-readable).

**Tier 2 — names a medium, one obvious API/chain.**
- **Academic journals → Paperguide + Springer [decided].** `paperguide` + `springer-meta-api` / `springer-openaccess-api` — both already in catalog. DOI/landing links; verify through the link.
- **Web → World Monitor + Tavily [decided].** `worldmonitor` + `tavily-mcp`. Purpose: reach the less-common web sources collectors don't routinely hit, so the system finds them rather than skipping them; agents still enrich the rest.

**Tier 3 — gap-flagged outlet categories (no bound collector): US national media, Foreign national media, US local media, Foreign local media, Think tanks, US government releases, Foreign government releases [decided].** Selection does NOT fire a bound collector — it triggers two background behaviors:
1. **Conductor reads the TraceGrid base in parallel** — news (domestic + foreign) tables, the Command Source Reference directory, and other covering tables — beside collection, not blocking it. Unverified context with source links, validated like any base read. Extends `missionSourceReference` / `missionMediaContext`; add the news-table reads.
2. **Collectors get a collection-gap directive** — tailor the opening searches to these areas first, but still search every other selected source as time allows. Tavily is the collectors' web-search tool for these areas.
These stay agent-collected; the system supplements and prioritizes. Do not build a generic "news API."

**Media & industry journals → Press Ranger [decided].** `pressranger-mcp` — journalist/coverage database. Encode only the coverage/journalist search read; metered contact reveals excluded (exact-task approval). Falls back to the Tier-3 gap behavior if empty.

**Intelligence reports → World Monitor + FBI Crime Data [decided].** `worldmonitor` + `fbi-cde-mcp` (keyless). Structured records with source links.

**Financial markets (new Source Scope option) → Equibles + Value Add VC + Tracetify [decided].** New checkbox in the "Media, Research & Official Sources" group — new `sourceId` (e.g. `financial-markets`) + a UI row. `equibles-mcp` + `valueaddvc-mcp` (keyless) + `tracetify-mcp` (company web-presence / SEO / growth signals; also the Corporate-focus binding). Addition to `sourceIds`; rides the same `source-governance.ts` change as the removals.

**Removed entirely — social platforms with no Scrape Creators endpoint [decided].** Discord, WhatsApp, Signal, Mastodon, WeChat, Weibo, VK, LINE: dropped from `sourceIds`, `sourceScopeGroups`, `SourceScope.tsx`, any GRIDLOCK per-platform routing, and tests. WhatsApp/Signal are also a propriety line (private/encrypted). `source-governance.ts` is not hash-locked.

## Keyword Search → Keenable (+ Scrape Creators when social is in scope) [decided]

- **Keenable** (`keenable-mcp`, `search_web_pages` + `fetch_page_content`): whenever keywords are listed, Keenable runs the keyword web search. Read-only, evidence path.
- **Conditional — Scrape Creators second:** if keywords are listed AND any social platform is toggled, SC is auto-included as a second encoded keyword API (its per-platform social search), alongside Keenable.
- The keyword(s) also remain the query arg passed to every other selected source's binding/chain and to the Tier-3 parallel base read.

## Collection Focus → per-focus bindings [decided]

A separate input from Source Scope — higher-level collection categories, each complementing the Source Scope bindings.
- **News → World Monitor + TraceGrid base.** `worldmonitor` + the Conductor's parallel base read.
- **Social Media → Scrape Creators** (`scrapecreators-mcp`).
- **Government → GovInfo + Legis.** `govinfo-mcp` + `legismcp` (both `DATA_GOV_API_KEY`).
- **Corporate → Tracetify** (`tracetify-mcp`; company web-presence / SEO / growth-audit research — also the Financial-markets binding).
- **Academic → Paperguide + Springer** (parity with Source Scope).
- **Dark Web → no current coverage.** No first-class dark-web collection provider in the catalog. Leave unbound, or treat as a gap-flagged focus until a real dark-web OSINT provider is added. Owner decision pending.
- **Documents → Extraction agent (a8) mandatory inclusion** + collector handoff for documents they cannot pull. Reuses a8's document-extraction path.
- **Images → same rule as Documents:** a8 mandatory + handoff; a8 describes images via AltGen.

## Language of output → mandatory local reasoning agent [decided]

Setting Language of output (Original or Translated) makes the local reasoning agent **a9** mandatory (required-inclusion gate). Rationale: idiom/register/connotation/translation fidelity is local reasoning machine translation does not settle. Open: confirm whether a12 (Sentiment) is also mandatory. Translated output depends on the reviewed translation integration (Google Translate); UI currently blocks it until that lands.

## Feature Scope → mandatory technical analyst [decided]

Any Feature Scope output toggled (all options; confirmed) makes the technical analyst **a10** mandatory, with the Mission Conductor subtly notified (quiet context, not a loud plan gap). Rationale: the CIL holds all U.S. doctrine, which a10 references to confirm each output's requirements.

## Mandatory-agent gates (summary)

Inputs that force an agent into the run rather than binding a provider:
- Language of output (either) → **a9** (local reasoning).
- Documents focus → **a8** (extraction) + collector handoff.
- Images focus → **a8** (extraction) + collector handoff.
- Feature Scope (any output) → **a10** (technical analyst) + subtle Conductor notification.

## Governance (every binding)

- Plan visibility: extend the #174 "system-embedded, so the system covers it" gap text to name what the system searched / checked.
- Validation unchanged: candidates/records are context until validated; each carries its source link.
- Evidence path, not raw fetch: route through `runningBaseCall` / `finished()` as `base:<provider>`, saved-before-sent, never replayed.
- Read-only: Press Ranger contact reveals, Tracetify traces/unlocks/audits, and any metered/write tool stay excluded (exact-task approval) — bind only the read ops.
- Cost at commit: billed calls fire at start-of-execution.
- Promotion mechanics: moving a provider from agent-catalog to encoded binding = remove it from the agents' offered catalog for that medium, add a silo carve-out, a lock ledger entry, restate "base is a floor." (Tier-3 gap categories and the mandatory-agent gates are not promotions.)

## Provider status (catalog IDs)

| Binding (input) | Provider(s) | Catalog id | Credential |
|---|---|---|---|
| Keyword search | Keenable (+ Scrape Creators if any social selected) | `keenable-mcp`; `scrapecreators-mcp` | set |
| Source Scope: social (13) | Scrape Creators | `scrapecreators-mcp` | set |
| Source Scope: LinkedIn fallback | Reach MCP | not in catalog | to add |
| Source Scope: Academic | Paperguide; Springer | `paperguide-*`; `springer-meta-api`/`springer-openaccess-api` | set / confirm |
| Source Scope: Web | World Monitor; Tavily | `worldmonitor`; `tavily-mcp` | set |
| Source Scope: Tier-3 outlet categories | (no provider — Conductor base read + collector gap directive) | — | n/a |
| Source Scope: Media & industry journals | Press Ranger | `pressranger-mcp` | set (verified) |
| Source Scope: Intelligence | World Monitor; FBI CDE | `worldmonitor`; `fbi-cde-mcp` | set; keyless |
| Source Scope: Financial markets | Equibles; Value Add VC; Tracetify | `equibles-mcp`; `valueaddvc-mcp`; `tracetify-mcp` | set; keyless; set |
| Focus: News | World Monitor + TraceGrid base | `worldmonitor` + base | set |
| Focus: Social Media | Scrape Creators | `scrapecreators-mcp` | set |
| Focus: Government | GovInfo; Legis | `govinfo-mcp`; `legismcp` | set (DATA_GOV_API_KEY) |
| Focus: Corporate | Tracetify | `tracetify-mcp` | set |
| Focus: Academic | Paperguide; Springer | `paperguide-*`; `springer-*-api` | set / confirm |
| Focus: Dark Web | none — no coverage | — | — |
| Focus: Documents | a8 extraction agent (mandatory) | — | n/a |
| Focus: Images | a8 extraction agent (mandatory) | — | n/a |
| Feature Scope: any output | a10 technical analyst (mandatory) + subtle Conductor notice | — | n/a |

## Open items

- Source-scope change (one PR, after the provider-removal lands): remove the 8 non-SC social platforms and add the Financial markets option (→ Equibles + Value Add VC + Tracetify).
- Add the Reach MCP connection (LinkedIn only); then encode the LinkedIn fallback.
- Keyword search: encode Keenable + the conditional SC rule.
- Collection Focus bindings; Dark Web decision (unbound vs gap-flagged vs source a provider).
- Tier-3 gap wiring (Conductor parallel base-read + collector directive).
- Mandatory-agent gates: Language→a9 (confirm a12); Documents→a8; Images→a8; Feature Scope→a10 + subtle Conductor notice. Unblock Translated output with the Google Translate integration.
- Confirm Springer credential is configured; all others above are already keyed or keyless.
- Sequence: provider-removal first → source-scope change → Tier 1 (Scrape Creators fan-out; LinkedIn SC→Reach once Reach is connected) → Keyword search → promote the catalog providers into their Source-Scope and Collection-Focus bindings → Tier-3 gap wiring + mandatory-agent gates → encoded verbs in parallel.
