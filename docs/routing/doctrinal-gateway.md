# GRIDLOCK doctrinal capability routing gateway

GRIDLOCK routes a mission in four deterministic steps and never names a server:

```text
[User prompt + UI toggles] ──> [Doctrinal capabilities] ──> [Abstract MCP Categories] ──> [Dynamic tool binding]
     IntakeState                gateway.ts                    gateway.ts                    Mission Tool Map, by category
     + workspace history         (Layers 1–3)                  Final = 0.5·V + 0.3·L + 0.2·U   planner.ts → the planner's catalog
```

Code lives in `lib/tracegrid/gridlock/`. The gateway (`gateway.ts`, `binding.ts`, `categories.ts`) knows only doctrinal
capabilities and categories; a test fails if any of it names a registry server. Servers join categories in the Mission
Tool Map, through the migration map `tool-taxonomy.json`.

## Doctrine it is grounded in

`scripts/gridlock/index_doctrine.py` indexes the reviewed publications and writes `doctrine-index.json`: every doctrinal
term, the publications and PDF pages it appears on, a short excerpt, and the DoD Dictionary definition where there is one.
A term found in no publication stops the run, so GRIDLOCK infers intent only from terminology the doctrine uses.

| Publication | Edition |
| --- | --- |
| DoD Dictionary of Military and Associated Terms | June 2025 |
| JP 2-0, Joint Intelligence | 22 October 2013 |
| JP 3-13, Information Operations | 27 November 2012, Change 1 of 20 November 2014 |
| JP 3-13.3, Operations Security | 6 January 2016 |
| JP 3-13.4, Military Deception (excerpt) | 26 January 2012 |
| DoDI 3115.12, Open Source Intelligence | 24 August 2010, Change 2 of 16 July 2020 |
| DoD OSINT Strategy 2024-2028 | 23 October 2023 |

Rebuild after a doctrine update: `pip install pymupdf && pnpm gridlock:index-doctrine --sources <folder of PDFs>`.

## Doctrinal capabilities

`doctrinal-capabilities.json` holds 10 capabilities, 85 cited terms and 148 operator aliases. An alias ("front company",
"disinformation") stands for a cited term ("threat network", "propaganda"), so every match is attributed to doctrine.
Cues choose among a capability's categories: "financial" selects Financial Markets, "directors" People Sourcing; a
mission that names none gets every category of the capability. Anchor pages are PDF pages of JP 2-0.

| Capability | Anchor (JP 2-0) | Feature scopes | Categories |
| --- | --- | --- | --- |
| Indications & Warning / Threat Activity / Anomalous Indicators | warning intelligence, p.14 | First Alert Feed, Source Discovery | Realtime Monitoring, Open Web Intel |
| Pattern of Life / Operational Routine / Asset Movements | patterns of life, p.38 | Geospatial Operating Picture, Temporal Integrity | Geopolitical Risk, Crime & Public Safety |
| Order of Battle / Corporate Layering / Financial Network Exploitation | order of battle, p.91 | Attribution Assessment, Visual Evidence Review | Corporate Registry, Financial Markets, People Sourcing |
| Information Environment / Adversarial Narrative / Cognitive Manipulation | information environment, p.17 | Polarization Assessment, Perspective Assessment | Information Integrity, Policy Research |
| Document and Media Exploitation | document and media exploitation, p.38 | | Media Extraction |
| Open-Source Intelligence / Publicly Available Information | open-source intelligence, p.38 | | Open Web Intel |
| Basic Intelligence / Reference Holdings | basic intelligence, p.52 | | Books & Wiki |
| Force Protection / Criminal Threats / Public Safety | force protection, p.30 | | Crime & Public Safety |
| Identity Intelligence / Biographic Profiling | identity intelligence, p.5 | | People Sourcing |
| Operational Environment (PMESII) / Political, Economic and Policy Factors | PMESII, p.34 | | Geopolitical Risk, Financial Markets, Policy Research |

The first four are the owner's mandated concepts; the other six reach the categories those four do not.

## Intake and conflicts

`resolveIntake({ raw_text_prompt, ui_feature_scopes, ui_collection_focus }, { profiles })` accepts feature scopes by the
owner's names (`FIRST_ALERT_FEED`) or the form's ids (`signals`). Matching tolerates plurals, hyphens and possessives, and a
negation ("do not", "skip", "no", "not") excludes what follows it in the same clause.

- Categories the doctrine supports are primary. With no UI selection, they are the whole answer.
- Categories only the toggles support are kept as secondary. When the text is heavy doctrinal language (a score of 2 or
  more), the result notes that the text takes priority.
- A category the text excludes is removed even when a toggle selected it.
- With no doctrinal match, the toggles lead, and a category found only by similarity joins them as primary only when its
  text score beats a toggle's 0.2. With nothing at all, nothing is routed and the operator is asked.

### Layer 1: workspace history

`resolveIntakeWithHistory(intake, recentWorkspaceHistory)` handles shorthand and zero-context prompts ("Run it", "Check the
tags", "same again for Niger"): eight or fewer content words, or a reference back such as "it", "same" or "again". When such
a prompt names no heavy doctrine, it inherits the categories of the last three workspace missions, weighted 0.5, 0.3 and
0.2 by recency (a secondary category counts half). A category reaching 0.5 becomes a primary routing vector and one
reaching 0.2 a secondary one; the prompt's own exclusions still apply, and a detailed prompt is never overridden. Missions
pass no workspace history (owner instruction, 2026-10-03: only the mission at hand is contemplated during an execution), so a
mission routes on its own intake; the layer remains for the routing benchmarks and simulation.

### Layer 2: hybrid score

Every category is scored `Final = 0.5·V + 0.3·L + 0.2·U`:

- `V`, semantic anchor score: the best cosine between any clause of the prompt (with negated words removed) and the
  category's anchors, embedded by a local all-MiniLM-L6-v2 model and rescaled between a floor and a ceiling.
- `L`, doctrinal lexicon weight: the capability's matched term weight over the heavy threshold, capped at 1.
- `U`, UI toggle bias: 1 when a feature scope or collection focus selects the category.

A text part (`0.5·V + 0.3·L`) of 0.15, the weight of one cited term, infers the category. A doctrinal match always infers
its categories; a category found only by similarity must also be the strongest text category. The floor (0.15), ceiling
(0.8) and margin (1) in `doctrinal-capabilities.json` were chosen by `pnpm gridlock:calibrate` on the tuning benchmark.

**The model.** `semantic.ts` runs the int8 ONNX export of sentence-transformers/all-MiniLM-L6-v2 (Xenova revision
`751bff3`, SHA-256 pinned) on the WebAssembly build of ONNX Runtime with one thread, inside the server process: no mission
text leaves TraceGrid and no network call is made. Each text is embedded on its own, because the int8 model quantizes
activations over a whole batch, so a text's vector never depends on what else was embedded; the same text gives the same
vector on every machine. Loading takes about 0.35 s and a clause about 8 ms. The model ships in the repository as six
offline archives in `data/models/all-MiniLM-L6-v2/` (about 21 MB of text), restored by `pnpm data:restore` at install
and build like the research data, and copied into the standalone server by `next.config.mjs`. `pnpm gridlock:model`
fetches and verifies the pinned files when the model is updated; `pnpm data:pack` then rebuilds the archives. If the
model cannot load, Layer 2 falls back to the lexical vector space (TF-IDF over the doctrine and the Mission Tool Map's
texts) and the routing notes say so.

**The anchors** (`semanticAnchors`) are the owner's everyday phrasings in `semantic-anchors.json` (Financial Markets,
Geopolitical Risk, Crime & Public Safety, Information Integrity) and the routing capability vocabulary in
`data/routing/capabilities.json`: each capability's label, description, seed phrases and paraphrases, under the category
of its registry cluster. Doctrine already scores through `L`, and doctrinal phrases and tool names that stand for several
categories blurred the space: adding them cost two to five points of first-choice accuracy on the tuning benchmark. The
held-out benchmark paraphrases are never anchors.

### Layer 3: spelling

Words of the 85 doctrinal terms are also matched by sound: a Metaphone match allows one edit per three letters
("survelence", "indicashuns"), and a Soundex match with the same first letter allows two edits on words of eight or more
letters ("propagamda"). A one-edit typo of any vocabulary word is still corrected. `real-words.json`, built offline from the
hunspell dictionary by `pnpm gridlock:real-words`, lists 428 English words a correction would otherwise turn into doctrine
("warming", "influenza", "interest"), and those are never corrected. Every correction is shown in the result's notes.

## The Mission Tool Map field

`Abstract_MCP_Category` is a single select limited to the 11 categories (`fldAbstrMcpCategory`, database column
`Abstract_MCP_Category`). It is mandatory once filled:

1. `pnpm gridlock:migrate-tool-map` creates the field, fills every row that has no category, and makes the field
   not-null. It takes the token as `TEABLE_APP_TOKEN` or `TEABLE_TOKEN`. `--defer-required` leaves the not-null step to
   the first sync after this code is deployed; `--recategorize` also replaces categories already set in the table.
2. The tool map sync writes a category on every new row and makes the field not-null once every row has one. Postgres
   refuses the constraint while any row is empty, and the app writes the table without the field until it exists, so an
   older deployment never breaks.
3. A category set in the table is kept by the sync, so an administrator can move a tool to another category without a code
   change.
4. Teable exposes no API for filter indexes: in the admin panel, open Table search and indexes, then Mission Tool Map,
   then Filter / sort indexes, and create the index on `Abstract_MCP_Category` (or accept the plan-backed recommendation).

The migration ran on the live table on 28 September 2026 with `--defer-required`: the field was created and all 228 rows
were filled (Open Web Intel 128, Media Extraction 97, People Sourcing 3). It stays optional until this branch's first sync,
because the deployed app still creates rows without it. The index in step 4 is still to be created.

A row's category comes from the first rule that applies in `tool-taxonomy.json`: its tool key pattern
(`provider_rtrvr-mcp:*`), its server in the owner's list, its registry cluster, the category its own words match most, then
Open Web Intel. New registry servers need no edit; the social-signals cluster maps to Open Web Intel.

Connected API and Teable-managed tools whose results render in TraceGrid get rows too (`renderableApiTools`). They use the
same category rules and list the agents that may use the connection, so GRIDLOCK assesses them like MCP tools. A tool
whose result stays in the provider's own dashboard gets no row. With the app's eight API providers in the snapshot, the
21-case matrix and the gold-set scores are unchanged. After deployment, the first sync adds the connected API tools' rows
to the live table.

## Binding and the planner

`bindTools(result, teableToolMapReader)` selects rows by category from the live table. PASS means every category bound
a connected tool; PARTIAL means some categories only have planned servers; FAIL means nothing usable was found.

Every catalog the interactive Mission Conductor builds (planner draft, Conductor plan, plan discussion, agent assignment
and a collector's fallback tool) comes from `routeMission` in `planner.ts`, one routing per step:

1. The mission's wording, analytical features and collection focus (including the focus its selected sources imply) and
   its workspace history are resolved by the gateway, using the Mission Tool Map's texts for Layer 2.
2. The Mission Tool Map is read by the resolved categories. Only rows found that way reach the planner, in category order,
   each labeled with its category. The next two categories by text evidence are bound as candidates, which on the
   benchmarks raises the share of intakes whose expected category is bound from about 50% to 71%.
3. A resolved category with no connected server becomes a plan gap, and open-source collection (the doctrine's covering
   discipline) is bound so collection can still proceed.
4. The web collector's reader and fallback come from the rows' capability text ("Primary web collector", "the reader for a
   proxy or a page that is hard to navigate") and category, not from server names in code.

So a tool added, moved or deleted in the table reaches the planner, and the screens that show its plan, without a code or
frontend change. The split ops and command tool authority rule calls in `interactive.ts` are unchanged; the owner
authorized this change to `interactive.ts` on 28 September 2026.

## Tool coverage and TraceGrid split ops

GRIDLOCK decides which tools a mission may use; GRIDLOCK tool coverage (`lib/tracegrid/conductor/tool-coverage.ts`)
decides how many of them each agent runs. The planner proposes at most eight tasks, one tool each, so without it an agent
ran only the tools its own tasks named and could never reach the 16 required tools that start TraceGrid split ops.

Coverage runs on every proposal and on every revision from the plan discussion, before the owner reviews the plan:

1. Every agent the proposal tasks gets one task on each other relevant MCP server GRIDLOCK routed for it: a server with a
   collection tool listed for that agent that mission tool containment allows, whatever its effect. Account, credit and
   health tools never count. The server's most necessary tool runs: required categories first, then GRIDLOCK's category
   order, the mission's own words, free reads, page readers and catalog order.
2. A server is required when GRIDLOCK bound it in a resolved category (primary, secondary, or the covering discipline for
   a category with no connected server). Servers found only in candidate categories are relevant but not required.
3. When the proposal's tools plus the required servers are 15 or fewer, the agent also runs its next most necessary tools
   until it holds 15, taking every other relevant server first. Relevant servers left out are listed for the owner.
4. When more than 15 are required, the reviewed plan holds up to 30 of them, one per server. At assignment the unchanged
   governed allocation puts the agent into split ops: replicas 1 to 16 hold 15 tools and replicas 17 to 32 the rest.
   Required servers beyond 30 are listed for the owner.
5. A tool GRIDLOCK routed runs without the owner's exact-task approval, whatever its effect: at assignment each mission
   grant records the routing, and the runtime honors it (see `docs/governance/agent-execution/README.md`). Mission tool
   containment still refuses automations, outbound actions and changes to external records; coverage lists those tools
   instead of adding them. In a routed run the planner sees only tools GRIDLOCK routed, so nothing waits for approval.
   With no GRIDLOCK routing at all, coverage adds only read-only tools and any other tool waits for exact-task approval.
   A proposal task on a tool TraceGrid cannot call, such as a reference lookup, is removed with a note.

Each tasked agent gets one line under the plan's coverage gaps and Conductor decisions. The accepted plan is what runs; a
server that becomes relevant after acceptance is reported at assignment and runs after a replan. Reviewed plans use
`reviewedPlanSchema`, which allows the coverage tasks; the planner's own proposal stays at eight tasks.

`pnpm test:tool-coverage-10k` routes 10,000 simulated missions: the 21 cases and the frozen gold set, on the production
snapshot, the snapshot with catalog servers connected, and moderate, dense and saturated synthetic registries. Each also
holds the app's eight API providers as Mission Tool Map rows. It runs the production planning catalog, wide net, coverage,
plan validation and split ops allocation, and recomputes every rule independently. On 28 September 2026, with GRIDLOCK
routing every tool and replacing the owner's approval, it passed with no violations in under four minutes:

| Measure | Result |
| --- | --- |
| Missions with a plan | 9,881 of 10,000 (119 had no collector for the selected sources) |
| Tasked agents | 45,382, averaging 11.87 tools |
| Agents under 16 required servers that ran every one | 44,126 of 44,126 |
| Agents in split ops | 1,256 in 697 missions, 77 at 30 tools with 360 more required servers reported |
| Relevant servers run | 93.7%; every one left out was reported |
| Tool uses that are not read-only, run without approval because GRIDLOCK routed them | 116,231 |
| Tasks that wait for approval | None: in a routed run the planner sees only tools GRIDLOCK routed |
| Owner revisions coverage was applied to again | 948 |

The production snapshot never needs split ops today: its largest requirement is 11 servers, for Entity and Record
Research. The 21-case matrix and the gold-set scores below are identical on `main` and with coverage in place.

## Verification

`pnpm gridlock:simulate` runs 21 messy intakes (empty UI, conflicting toggles, formal terminology, typos, negations) and
prints the diagnostic matrix; `pnpm test:gridlock-gateway` asserts the same checks. All 21 route to the expected doctrinal
capability and category.

| Tool Map | PASS | PARTIAL | FAIL |
| --- | --- | --- | --- |
| Snapshot of the app's providers, the native tool rows and the registry's planned servers | 15 | 5 | 1 |
| The same once the FBI Crime Data Explorer and the native Google Fact Check call are connected (`--connect-catalog`) | 21 | 0 | 0 |

The simulation holds no mock rows. `--connect-catalog` adds only what connecting changes: the tools the provider catalog
registers for a catalog server the app has not connected yet, by the names it allows (for the FBI server, its six reviewed
tools), and the native tool rows, which become active. Missions 6 and 8 then bind `native:google_fact_check` in
Information Integrity. In the snapshot, where neither is connected, missions 3, 5, 6, 8 and 21 stay PARTIAL and 19 FAILs.
`--live` reads the live table, which holds the 10 connected servers' 228 tools (Open Web Intel, Media Extraction, People
Sourcing) and the planned native row, until the first sync after deployment adds the registry's planned rows.

## Servers for Crime & Public Safety and Information Integrity

A Mission Tool Map row becomes active only when an administrator connects its server and TraceGrid discovers its tools, so
the sync never writes an active row for a server that is not connected.

**FBI Crime Data Explorer (`fbi-cde-mcp`)** is a catalog provider: the open-source Pipeworx pack
(github.com/pipeworx-io/mcp-fbi-crime) at its hosted endpoint `https://gateway.pipeworx.io/fbi-crime/mcp`, public and
keyless, serving FBI CDE data from api.usa.gov. The gateway lists 42 tools; TraceGrid registers only the six crime-data
tools (`list_agencies`, `get_agency`, `national_estimate`, `state_summary`, `agency_summary`, `list_offense_slugs`), all
read-only and categorized Crime & Public Safety, with the owner's capability text. Connect it under Integrations; the next
sync writes its rows, and missions 3, 5 and 19 bind a connected tool. Queries go through a third-party gateway.

On 28 September 2026 its `national_estimate` returned `from` and `to` as text where its own output schema declares numbers.
The MCP client checks results against the declared schema, so TraceGrid records that call as a provider error ("does not
match its own declared output schema"), not as an uncertain call: the mission notes the gap, the collector tries another
reviewed tool, and the run continues. `list_agencies` returned data the same day.

**Google Fact Check API (Native)** replaces the AG2 server, which was self-hosted only and took the Google key as a tool
argument. TraceGrid calls `claims:search` itself (`lib/tracegrid/native-fact-check.ts`). It is one read-only GET whose only
inputs are `query`, `reviewPublisher`, `maxAgeDays` and `languageCode`. The Teable secret `GOOGLE_FACT_CHECK_TOOLS_KEY` is
sent only as the `X-Goog-Api-Key` header; `docs/supplied-provider-integrations.md` has the details. The call is this
Mission Tool Map row:

| Field | Value |
| --- | --- |
| Tool Key | `native:google_fact_check` |
| Tool Name | Google Fact Check API (Native) |
| Provider | `native_platform` |
| Remote Name | `fact_check:search_claims` |
| Effect | `read` |
| Agent IDs | `a3,a8` |
| Capability | Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem. |
| Parameters | `query, reviewPublisher, maxAgeDays, languageCode` |
| Tool ID | `tool_native_gfactcheck_09282026_info_integrity` |
| Connection ID | `provider_google-fact-check-api` once connected |
| Renderable | `true` once connected and checked |
| Abstract_MCP_Category | `INFORMATION_INTEGRITY`, by the taxonomy's tool key rule |

The sync writes the row every time, and the migration inserts it when it is missing. GRIDLOCK reads it by category like
any other row. The planner filters, labels and ranks it exactly as it does MCP tools.

Like an MCP row, it is renderable only while its connection is enabled and has passed its check. Until an administrator adds
Google Fact Check API (Native) under Integrations and Test connection succeeds, the row is planned. GRIDLOCK then reports
Information Integrity as a gap instead of binding a call that cannot run.

`read` is TraceGrid's read-only effect: the runtime skips per-task approval only for `read`. The Mission Commander cannot
assign itself a tool that is not MCP, so the row lists only `a3` and `a8`. Validation inherits the tool from the collector,
as it does for MCP rows.

## Deployment

1. Installs and builds restore the model archives offline (`pnpm data:restore` runs at postinstall and before
   `next build`), and `next.config.mjs` copies the model and the ONNX Runtime WebAssembly files into the standalone
   server. A fresh clone restores and verifies all 16 archives, including the six model parts.
2. `pnpm gridlock:verify-tool-map` checks the live table without changing it. The field must exist as a single select of
   exactly the 11 categories that refuses new options, every row must have a category, and every native tool row must be
   present. Then the table is ready for NOT NULL.
3. Once this code is deployed, `pnpm gridlock:migrate-tool-map` inserts any missing native tool row, fills any row created
   since, makes `Abstract_MCP_Category` NOT NULL, and re-reads the table to confirm; it exits with an error otherwise. The
   first Mission Tool Map sync after deployment does the same on its own and adds the planned registry rows. Running the
   enforcing step before deployment would make the older deployment's new rows fail, so the live runs used
   `--defer-required`. On 28 September 2026 that run inserted `native:google_fact_check`, and verify-tool-map then
   reported 229 rows, all categorized. Until this code is deployed, the older deployment's sync deletes rows it does not
   write, so the row can disappear again; the first sync after deployment writes it back.
4. The filter index on `Abstract_MCP_Category` is still to be created in the Teable admin panel.
5. Add Google Fact Check API (Native) under Integrations and choose Test connection. With `GOOGLE_FACT_CHECK_TOOLS_KEY`
   granted to the app, and the app republished so the published runtime has the value, the check passes. The next sync
   then makes `native:google_fact_check` renderable, and fact-checking missions such as 6 and 8 bind it.

Three conductor tests fail on this branch and on its base alike (`tracegrid-diverse-mission-gauge`,
`tracegrid-engine-million`'s controlled missions, `tracegrid-simple-scope-100k`). Their fixtures use a generic MCP
connection with no registered domain; under the locked command tool authority rule such a connection stays closed to
specialists until an administrator selects agents for it, so the Conductor's readiness check finds no assignable tool.
The gap is in those fixtures, not in GRIDLOCK or production data.

## Accuracy on general intakes

`pnpm gridlock:evaluate` scores category routing on the routing benchmarks, taking each label's category from its registry
domain. These are general intakes, most without doctrinal wording, so they measure how far GRIDLOCK reaches beyond doctrine.
Validation set (`gold-simulated.jsonl`, 2,000 intakes, never used for calibration):

| Gateway | Exact primary categories | First primary correct | Expected category bound | Planner binding (with two candidates) |
| --- | --- | --- | --- | --- |
| Doctrine only, before Layers 1–3 | 22.4% | 40.2% | 36.3% | |
| Lexical vectors over doctrine and Mission Tool Map texts | 25.7% | 47.3% | 49.2% | 70.9% |
| all-MiniLM-L6-v2 semantic anchors | 37.1% | 76.9% | 71.0% | 90.5% (3.7 categories per intake) |

The planner reaches the tools for the expected category on 90.5% of held-out intakes. Most benchmark conditions are built
from the same capability vocabulary the anchors use; the held-out paraphrase condition avoids it, and there the semantic
layer puts the expected category first on 80.5% of intakes and binds it on 86.0%. The gateway's own primary set is exact on
37.1%: it often adds a toggled or second category beside the right one, which the planner tolerates but the strict measure
does not. Typos and shorthand remain the weakest condition (48% bound by the gateway alone).
