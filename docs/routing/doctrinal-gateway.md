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
reaching 0.2 a secondary one; the prompt's own exclusions still apply, and a detailed prompt is never overridden. The
interactive conductor passes the caller's last three missions in the workspace that were started before this one, so the
history stays the same from planning to agent assignment.

### Layer 2: hybrid score

Every category is scored `Final = 0.5·V + 0.3·L + 0.2·U`:

- `V`, vector similarity: the TF-IDF cosine (words, word pairs, four-letter groups) between the prompt's affirmed words
  and the category's closest text, rescaled between a floor and a ceiling. A category's texts are its doctrinal
  vocabulary and the Mission Tool Map's own tool names and server descriptions, read from the table at routing time. No
  model or network call is involved, so the same intake and table always give the same score.
- `L`, doctrinal lexicon weight: the capability's matched term weight over the heavy threshold, capped at 1.
- `U`, UI toggle bias: 1 when a feature scope or collection focus selects the category.

A text part (`0.5·V + 0.3·L`) of 0.15, the weight of one cited term, infers the category. A doctrinal match always infers
its categories; a category found only by similarity must also be the strongest text category. The floor (0), ceiling
(0.8) and margin (1) in `doctrinal-capabilities.json` were chosen by `pnpm gridlock:calibrate` on the tuning benchmark.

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

## Verification

`pnpm gridlock:simulate` runs 20 messy intakes (empty UI, conflicting toggles, formal terminology, typos, negations) and
prints the diagnostic matrix; `pnpm test:gridlock-gateway` asserts the same checks. All 20 route to the expected doctrinal
capability and category.

| Tool Map | PASS | PARTIAL | FAIL |
| --- | --- | --- | --- |
| Snapshot of the app's providers and the registry's planned servers | 15 | 4 | 1 |
| The same with the simulation's proxy mock rows | 20 | 0 | 0 |

Crime & Public Safety and Information Integrity have no connected server: every server in both is planned.
`simulation-proxies.json` stands in `fbi-cde-mcp` and `simple-fact-checker-mcp` for them in the simulation only; the rows
are never written to the table, assigned or called. `--no-proxies` runs the snapshot alone and `--live` the live table,
which today holds only the 10 connected servers (Open Web Intel, Media Extraction, People Sourcing) until the next sync adds
the planned rows.

`pnpm gridlock:evaluate` scores category routing on the routing benchmarks, taking each label's category from its registry
domain. These are general intakes, most without doctrinal wording, so they measure how far GRIDLOCK reaches beyond doctrine.
Validation set (`gold-simulated.jsonl`, 2,000 intakes, not used for calibration):

| Gateway | Exact primary categories | First primary correct | Expected category bound | Nothing resolved |
| --- | --- | --- | --- | --- |
| Doctrine only, before Layers 1–3 | 22.4% | 40.2% | 36.3% | 28.4% |
| Layers 2–3, doctrine texts only | 24.4% | 42.3% | 39.3% | 24.3% |
| Layers 2–3 with the Mission Tool Map texts | 25.7% | 47.3% | 49.2% | 3.9% |
| The planner's binding (plus two candidates) | | | 70.9% | |

The 90% target is met on the doctrinal simulation, not on these general intakes: a lexical vector cannot relate words the
doctrine and tool descriptions do not share ("gdp growth" and "economic indicators"). Closing that gap needs semantic
embeddings, which were measured earlier at a 94% ceiling on held-out phrases.
