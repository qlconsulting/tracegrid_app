# Analyst tools and daily Country PMESII research

Verified 2026-10-02 UTC. The owner’s Cursor handoff and subsequent country-context/daily-research requests are implemented. Authoritative source was GitHub `main` at `32b232c14d5f4ecef19fba68810d3b5ca42a1f93`; the saved app export and local source were compared before editing and again before saving. Managed regeneration was reconciled, and interrupted edits were restored exactly from session records after sandbox restarts.

## Visible behavior

- Translator calls Google Cloud Translation v2 in plain-text mode, retains the original string including whitespace, reports detected language, and uses a header-only server key. Requests have a 20-second provider limit and no retries.
- Social Research uses its own ScrapeCreators adapters for Reddit, YouTube, TikTok, Instagram reels and LinkedIn public posts. It fetches one page per selected supported platform, filters dates and public post URLs, deduplicates and enforces the overall limit. Missing or failed platform coverage is explicit; X, Facebook and Telegram keyword searches are unavailable. Total provider budget is 30 seconds.
- Information Domain Analysis collects up to 12 dated public-news headlines, reads the current Country PMESII table, and makes one forced structured call to the smallest available app-credit instance model. Every substantive entry must cite a collected URL. Unselected facets are removed. Sentiment-only requests return the limitation without news collection or synthesis. The complete collection/model budget is 45 seconds.
- Country context can be selected explicitly or matched from covered country names in the subject. The tool reads the table anew for each analysis, retains assessment/source/review dates, marks stale and unassessed cells honestly, and shows the recorded cells. Saved assessments are supplemental context, not independently verified evidence. Analysis requests do not write the table.

## Daily source research

Routine `rtnyNXqGXJ8ElHtE3wY`, **TraceGrid Country PMESII daily source research**, is active at **08:30 America/Los_Angeles**, starting October 2, 2026. It uses native public web search and page retrieval and runs independently of app deployment. The existing freshness-only workflow `wfltF3oE6NTLguczU4Z` remains unchanged at 09:20 Pacific.

Its first run, `rrnDyN1nNMlbRAJRZV6`, completed successfully at `2026-10-02T00:09:34.417Z`:

- 30 countries searched; 30 searches and 37 source-page reads.
- 20 existing cells updated with dated, attributed sources; the saved rows were independently queried and confirmed.
- No conflicts or displaced prior assessments; all changed cells were previously empty.
- 1,060 cells remained unassessed. Ten countries had no defensible cell update. Seven candidate pages returned HTTP 403 and were not used.

The exact recurring instructions are in `docs/automation/country-pmesii-daily-source-review.txt`. They cap work, require original-page evidence, preserve prior assessment history, compare rows again before writes, and report gaps and failures. This is reference maintenance, not mission execution or mission validation.

## Validation

| Check | Result |
| --- | --- |
| `pnpm test:analyst-workspace` | 13 passed, including the unchanged import allowlist, key handling, response normalization, error mapping, dates, citations, model selection and PMESII freshness. |
| `pnpm test:analyst-axiom` | 6 passed; original local engines and vendored source parity retained. |
| Application separation test | 2 passed. |
| All test commands in `.github/workflows/governance-locks.yml` | 318 passed across the workflow’s eight test commands. |
| `pnpm build:mission-worker` | Passed. |
| Authenticated analyst browser suite | Passed at desktop and 390px mobile: all six pages, structured results, source links, PMESII cells, error recovery, no browser errors and no mission requests. |
| `pnpm exec eslint .` | Passed with 0 errors and 7 existing warnings outside the new tools. |
| Live Translator | HTTP 200 in 3.3 seconds; Spanish detected, real English translation, original whitespace preserved. |
| Live Social Research | HTTP 200 in 3.7 seconds; five public Reddit posts within the requested time window. |
| Live Information Domain | HTTP 200 in 18.8 seconds; 12 dated sources, cited narratives, and 36 Ukraine PMESII cells with their true unassessed state. |
| API validation/access checks | Invalid bodies rejected; requests without the required same-origin browser context rejected. Responses retain `private, no-store`. |

The first live Information Domain call hit the 45-second guard. Selecting the small instance model, disabling extended reasoning and bounding the prompt/output resolved the tested case; no background execution or increased request deadline was introduced.

A full-project TypeScript recheck was interrupted by sandbox restarts and is not claimed as passing. An earlier completed check had pre-existing repository diagnostics and identified a new failure-code literal; that literal was corrected to the existing supported code. Focused unit tests, lint, browser compilation and live API calls passed after the correction.

## Deployment keys

Read-only configuration check on October 2, 2026; no credentials were copied, rotated or logged, and no deployment was requested:

| Key | Preview | Netlify | Action |
| --- | --- | --- | --- |
| `GOOGLE_TRANSLATE_API_KEY` | Available and live-tested | Missing | Add the existing key for functions/runtime before production use. |
| `SCRAPE_CREATORS_API_KEY` | Available and live-tested | Missing | Add the existing key for functions/runtime before production use. |
| `TEABLE_AI_API_KEY`, `TEABLE_AI_API_BASE_URL` | Available and live-tested | Present | No new grant needed for this work. |
| `TEABLE_API_URL`, `TEABLE_APP_TOKEN` | Available; country table read succeeded | Present | Existing server connection. |
| `GOOGLE_FACT_CHECK_TOOLS_KEY` | Missing | Missing | Existing Fact Checker requirement; its current fallback returned HTTP 400 during the browser check. Fact Checker was not modified. |

The daily PMESII routine uses native research tools and is already active; it does not depend on those missing Netlify keys.

## Changed files and preservation

Each tool’s three own folders contain its contract, service, route and page changes:

- `lib/tracegrid/analyst/translator/{contract,service}.ts`
- `lib/tracegrid/analyst/social-research/{contract,provider,service}.ts`
- `lib/tracegrid/analyst/information-domain/{contract,service,sources,pmesii,pmesii-store}.ts`
- `app/api/analyst/{translator,social-research,information-domain}/route.ts`
- The `Translator.tsx`, `SocialResearch.tsx` and `InformationDomain.tsx` pages under `app/(analyst)/analyst/`.
- `tests/tracegrid-analyst-workspace.test.ts` and `tests/tracegrid-analyst-workspace.browser.cjs`.
- `docs/integrations/analyst-workspace.md`, `teable.md`, the daily routine prompt and this verification record.

No owner-locked files, approval hashes, silo allowlist, Axiom Forge vendor files, GRIDICON files, `netlify.toml`, build scripts, sidebar order, authentication or mission behavior were changed by this implementation. The Grid and Axiom Forge presentation and local workflows remain as supplied by authoritative main.
