# Analyst Workspace tools

Owner request, 2026-10-01: add Fact Checker, Sentiment Analysis, Intelligence Information Report, Translator, Social Research and Information Domain Analysis under Analyst Workspace. The fact checker uses Google Fact Check for now, Sentiment Analysis is built on GRIDICON, and the IIR uses the CIA information report template with a chat interface. Each workspace is siloed, with no cross-contamination or mixing of code.

| Tool | Page | Status | Service |
| --- | --- | --- | --- |
| Fact Checker | `/analyst/fact-checker` | Live | Google Fact Check Tools claim search. Requires `GOOGLE_FACT_CHECK_TOOLS_KEY` in the server environment; without it the page reports that the service is not configured. |
| Sentiment Analysis | `/analyst/sentiment` | Live | VADER for the whole text and each sentence; GRIDICON through `attachGridiconToHandoff`, shown with the existing `GridiconBadge`. No provider or credits. |
| Intelligence Information Report | `/analyst/intelligence-report` | Live | Chat drafts the CIA-format fields with the app's Teable-credit model (`TEABLE_AI_API_BASE_URL`, `TEABLE_AI_API_KEY`). It fills only what the analyst supplies, never sets reliability or credibility grades unless stated, and keeps fields the analyst edited. Classification is fixed at UNCLASSIFIED. |
| Translator | `/analyst/translator` | Implemented | Google Cloud Translation v2, plain text, original preserved verbatim, automatic language detection. Uses `GOOGLE_TRANSLATE_API_KEY` in a header; one request with a 20-second limit. |
| Social Research | `/analyst/social-research` | Implemented | ScrapeCreators public searches for Reddit, YouTube, TikTok, indexed Instagram reels and indexed LinkedIn posts. Uses `SCRAPE_CREATORS_API_KEY` in a header. One page per selected supported platform, no retries, 30-second total budget. |
| Information Domain Analysis | `/analyst/information-domain` | Implemented | Axiom Forge builds an expert analyst for each run at the most specific geography given; dated public news headlines in English plus up to two requested languages; the latest Country PMESII running reference. One forced, validated app-credit analysis call. Citation allowlist, labelled expert context, selected facets only, recommendations for the stated purpose, explicit coverage gaps, 180-second total budget. |

GRIDICON: `docs/governance/gridicon-lock.md` permits new callers of `attachGridiconToHandoff` with owner approval. The owner's instruction that Sentiment Analysis is built on GRIDICON is that approval. The lexicon, scorer, handoff enricher and badge are unchanged.

## Silo rule

Each tool's code lives only in its own folders: `lib/tracegrid/analyst/<tool>/`, `app/api/analyst/<tool>/` and `app/(analyst)/analyst/<tool>/`. A tool may import its own files, the platform sign-in and request checks (`runtime/contracts`, `engine`, `identity`, `identity-scope`, `request-policy`), for Sentiment Analysis only GRIDICON, and for Information Domain Analysis only the organic Axiom Forge agent generator. It never imports another tool or mission workspace state. `app/(analyst)/analyst/layout.tsx` provides sign-in, the sidebar and the page frame only. `tests/tracegrid-analyst-workspace.test.ts` enforces this.

## Coverage and country context

Social Research reports X, Telegram and Facebook as unavailable for keyword post searches. Supported searches can also be unavailable independently. Failed platforms are reported while successful results remain usable; all-provider failure returns a plain error. Results require a public HTTPS post URL on the expected platform, author, text and a publication time inside the requested window. Missing dates, private flags, malformed URLs and future or old entries are excluded. Results are deduplicated and limited across platforms. YouTube timestamps may be approximate. Instagram and LinkedIn search coverage depends on public indexing. Engagement is not evidence of accuracy.

Information Domain Analysis uses its own Google News RSS reader: the English edition plus up to two editions for the requested languages (a language without an edition is reported as not searched), at most 10 dated headlines per edition and 20 in all. Named sources restrict, and excluded sources remove, headlines by publisher name or domain. These are reporting leads, not full articles or independent verification. Public source links are retained exactly. Every entry states its support: reporting entries must cite collected URLs; expert-context entries carry the analyst's regional knowledge and are labelled in the page and counted in the limitations. The app-credit assistant treats source content and the agent architecture as untrusted data, distinguishes reporting from interpretation, and returns empty arrays for unsupported or unselected facets. Sentiment remains a stated limitation; no GRIDICON caller was added.

Owner decisions, 2026-10-14 (analytic standard from Quintin's Laos and Türkiye products, see the TraceGrid project docs `information-domain-analytic-standard.md` and `information-domain-doctrine-review.md`):

- Every intake answer is required: subject, geography, purpose and desired output, decision supported, recipient, depth, languages, actors and audiences of interest (named, or explicitly left to discovery) and sources (open coverage, or named sources only). Exclusions are optional.
- The expert is defined at the most specific geography given: a locality makes a locality expert, else a country makes a country expert, else a region makes a regional expert. At least one is required; broader levels are context only. The output is scoped to that threshold.
- Axiom Forge builds that expert for each run through the organic agent generator (`runOrganicAxiom('final', 'agent', …)` in `lib/tracegrid/conductor/axiom-organic.ts`), recorded as a `tracegrid-intelligence` / `information-domain-agent` API call. Its system, doctrine and specification guide the analysis call and are shown in the page; they are never evidence. When the generator does not complete, TraceGrid builds the same layered specification without a model and says so. This is the one import outside the tool's folders, allowed in the silo test for `expert.ts` only.
- Culture and reception, and control and access, are part of the Channels facet.
- Recommendations answer the stated purpose for a human decision, with performance and effect indicators kept separate. They are lawful, attributable and truthful: no deception of the public, impersonation, fabricated personas, covert amplification, harassment or targeting of private individuals.

The Country field selects the running Country PMESII table. Without it, covered country names in the subject, locality and region are matched automatically. The tool performs a fresh, authenticated, read-only SQL request through its own transport; no mission or country-maintenance service is imported. All six PMESII variables and cell guidelines remain available as context. Assessment/source dates, freshness status, review timestamps and source links appear in the output. Unassessed cells and framework starting links are not treated as evidence. A failed table read is disclosed rather than replaced with invented context. Analysis requests never write the table.

## Daily Country PMESII source research

Owner-authorized routine `rtnyNXqGXJ8ElHtE3wY` is active daily at **08:30 America/Los_Angeles**. It uses native public web search and page retrieval, independently of app deployment or a mission. Its exact instructions are in [the routine prompt](../automation/country-pmesii-daily-source-review.txt). Each run searches the covered countries and updates only existing cells with dated, readable source material matching the cell guideline. It preserves previous assessments, source dates and history, checks for concurrent changes, and records source quotations in its receipt. It does not label reference research as validated mission evidence.

The existing freshness-only workflow `wfltF3oE6NTLguczU4Z` remains active at 09:20 Pacific. Source research does not replace it. The initial research run `rrnDyN1nNMlbRAJRZV6` completed on 2026-10-02 UTC: 30 country searches, 37 source reads, 20 sourced updates independently confirmed in the table, no conflicts, and 1,060 cells still unassessed. Future runs are not guaranteed to find a defensible change; zero updates with an honest coverage receipt is valid.

## Deployment configuration

Translation requires `GOOGLE_TRANSLATE_API_KEY`; social search requires `SCRAPE_CREATORS_API_KEY`. Information Domain synthesis requires `TEABLE_AI_API_BASE_URL` and `TEABLE_AI_API_KEY`, with an instance model. Country PMESII reads use the app's server-side `TEABLE_API_URL` and `TEABLE_APP_TOKEN`. Keys travel only in headers and are not forwarded to clients. Provider keys on Netlify belong in functions/runtime scope, never builds scope. This implementation does not sync keys or deploy the app.

## Verification

- `pnpm test:analyst-workspace`: unchanged silo allowlist, sidebar/routes and sign-in ordering, existing tools, translation preservation and key handling, all five social adapters, time-window filtering, partial/empty/error states, strict citations, instance-model selection and PMESII provenance.
- `tests/tracegrid-analyst-workspace.browser.cjs`: authenticated desktop/mobile rendering, real local sentiment, Fact Checker service state, controlled IIR and new-tool results, citations, country context, preserved source whitespace and error recovery. `ANALYST_LIVE_AI=1` sends one real IIR turn.
