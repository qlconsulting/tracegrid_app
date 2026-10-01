# Analyst Workspace tools

Owner request, 2026-10-01: add Fact Checker, Sentiment Analysis, Intelligence Information Report, Translator, Social Research and Information Domain Analysis under Analyst Workspace. The fact checker uses Google Fact Check for now, Sentiment Analysis is built on GRIDICON, and the IIR uses the CIA information report template with a chat interface. Each workspace is siloed, with no cross-contamination or mixing of code.

| Tool | Page | Status | Service |
| --- | --- | --- | --- |
| Fact Checker | `/analyst/fact-checker` | Live | Google Fact Check Tools claim search. Requires `GOOGLE_FACT_CHECK_TOOLS_KEY` in the server environment; without it the page reports that the service is not configured. |
| Sentiment Analysis | `/analyst/sentiment` | Live | VADER for the whole text and each sentence; GRIDICON through `attachGridiconToHandoff`, shown with the existing `GridiconBadge`. No provider or credits. |
| Intelligence Information Report | `/analyst/intelligence-report` | Live | Chat drafts the CIA-format fields with the app's Teable-credit model (`TEABLE_AI_API_BASE_URL`, `TEABLE_AI_API_KEY`). It fills only what the analyst supplies, never sets reliability or credibility grades unless stated, and keeps fields the analyst edited. Classification is fixed at UNCLASSIFIED. |
| Translator | `/analyst/translator` | Template | Page and contract ready; the route returns HTTP 501 until a translation service is chosen. |
| Social Research | `/analyst/social-research` | Template | Page and contract ready; the route returns HTTP 501 until public social providers are connected. |
| Information Domain Analysis | `/analyst/information-domain` | Template | Page and contract ready; the route returns HTTP 501 until its collection and analysis services are connected. |

GRIDICON: `docs/governance/gridicon-lock.md` permits new callers of `attachGridiconToHandoff` with owner approval. The owner's instruction that Sentiment Analysis is built on GRIDICON is that approval. The lexicon, scorer, handoff enricher and badge are unchanged.

## Silo rule

Each tool's code lives only in its own folders: `lib/tracegrid/analyst/<tool>/`, `app/api/analyst/<tool>/` and `app/(analyst)/analyst/<tool>/`. A tool may import its own files, the platform sign-in and request checks (`runtime/contracts`, `engine`, `identity`, `identity-scope`, `request-policy`), and, for Sentiment Analysis only, GRIDICON. It never imports another tool or mission workspace state. `app/(analyst)/analyst/layout.tsx` provides sign-in, the sidebar and the page frame only. `tests/tracegrid-analyst-workspace.test.ts` enforces this.

## Finishing a template

Implement `lib/tracegrid/analyst/<tool>/service.ts` against the existing contract, then replace the 501 response in `app/api/analyst/<tool>/route.ts` with the service result. The page already sends the contract request and renders the contract result. Keep the silo rule; a tool that needs another tool's capability gets its own implementation.

## Verification

- `npm run test:analyst-workspace`: silo imports, sidebar and routes, Fact Checker key handling and HTTPS-only reviews, VADER and GRIDICON results, IIR edit protection and report format, IIR model selection and prompt rules, template contracts.
- `tests/tracegrid-analyst-workspace.browser.cjs`: every page against an authenticated server, including real local sentiment scoring, the Fact Checker service state, an IIR chat turn and the template notices. `ANALYST_LIVE_AI=1` sends one real IIR turn.
