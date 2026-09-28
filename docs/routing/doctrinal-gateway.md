# GRIDLOCK doctrinal capability routing gateway

GRIDLOCK routes a mission in four deterministic steps and never names a server:

```text
[User prompt + UI toggles] ──> [Doctrinal capabilities] ──> [Abstract MCP Categories] ──> [Dynamic tool binding]
     IntakeState                gateway.ts                    gateway.ts                    Mission Tool Map, by category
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

`resolveIntake({ raw_text_prompt, ui_feature_scopes, ui_collection_focus })` accepts feature scopes by the owner's names
(`FIRST_ALERT_FEED`) or the form's ids (`signals`). Matching tolerates plurals, hyphens, possessives and one-letter typos
of doctrinal words, and a negation ("do not", "skip", "no", "not") excludes what follows it in the same clause.

- Categories the text supports are primary. With no UI selection, they are the whole answer.
- Categories only the toggles support are kept as secondary. When the text is heavy doctrinal language (a score of 2 or
  more), the result notes that the text takes priority.
- A category the text excludes is removed even when a toggle selected it.
- With no doctrinal text, the toggles decide. With neither, nothing is routed and the operator is asked.

## The Mission Tool Map field

`Abstract_MCP_Category` is a single select limited to the 11 categories (`fldAbstrMcpCategory`, database column
`Abstract_MCP_Category`). It is mandatory once filled:

1. The first tool map sync after deployment creates the field, if the app token may, then writes a category on every row.
2. Once every row has one, the sync makes the field not-null. Postgres refuses the constraint while any row is empty, and
   the app keeps writing and reading the table without the field until it exists, so an older deployment never breaks.
3. `pnpm gridlock:migrate-tool-map` does the same on demand, backfilling existing rows from their keys.
4. Teable exposes no API for filter indexes: in the admin panel, open Table search and indexes, then Mission Tool Map,
   then Filter / sort indexes, and create the index on `Abstract_MCP_Category` (or accept the plan-backed recommendation).

A row's category comes from the first rule that applies in `tool-taxonomy.json`: its tool key pattern
(`provider_rtrvr-mcp:*`), its server in the owner's list, its registry cluster, the category its own words match most, then
Open Web Intel. New registry servers need no edit; the social-signals cluster maps to Open Web Intel.

## Binding and verification

`bindTools(result, teableToolMapReader)` selects rows by category from the live table. PASS means every category bound
a connected tool; PARTIAL means some categories only have planned servers; FAIL means nothing usable was found.

`pnpm gridlock:simulate` runs 20 messy intakes (empty UI, conflicting toggles, formal terminology, typos, negations) and
prints the diagnostic matrix; `pnpm test:gridlock-gateway` asserts the same checks. All 20 route to the expected doctrinal
capability and category. Crime & Public Safety and Information Integrity bind no active tool yet: every server in both is
still planned, so connecting one (FBI CDE, ShadowBroker, a fact-checking server) completes them.

## Owner decision

The Mission Conductor builds its planning catalog in `lib/tracegrid/conductor/interactive.ts`, which the split-ops lock
protects. Passing the gateway's categories to that call, so planning prefers the bound tools, needs the owner's written
approval of that one change.
