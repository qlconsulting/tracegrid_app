# GRIDLOCK routing lexicon report

Lexicon version `ffa98ea309a6`. Not approved for use yet: see the gates below.

- Capabilities: 53; routing terms: 846 (643 curated, 203 doctrine); anti terms: 2
- Doctrinal terms: 103 entries with 221 forms; action classes: 20 with 218 verbs
- Providers profiled: 75, including 8 reviewed REST APIs from the app's contracts; tools profiled: 1142
- Documented tools TraceGrid withholds or blocks, left out: 18; account-management tools left unrouted: 46
- Tool-mined candidate terms awaiting review: 16757; plumbing terms dropped: 17
- Review sheet rows: 1032
- Identifier patterns: arxiv_id, bill_number, cik, doi, email, isbn, linkedin_url, pmid, ticker

## Gates

| Gate | Result | Detail |
| --- | --- | --- |
| Learning safeguards reviewed on this run | pass | The code's learning thresholds match the word and methodology policy (data/routing/policy.json) and stay within its limits. |
| The lexicon is independent of the tool catalog | pass | Rebuilt with no tools at all, the lexicon keeps the same version: tools change only which tools serve a capability. |
| Every connected tool maps to a capability | not yet | 29 connected providers; 6 without a tool list (chooseflow-mcp, creator-insights-mcp, opsbliss-mcp, paperguide-mcp, pressranger-mcp, scrapecreators-mcp); 0 unmapped tools. |
| Every capability has enough rated terms, including paraphrases | pass | At least 10 kept terms and 2 paraphrases each. Short: none. |
| No heavy term spans unrelated domains | pass | Terms weighted 3 or more in two domains: none. |
| Reviewers agree on every kept term | pass | 0 reviewed pairs whose reviewers disagree were left out; 0 curated or doctrinal terms the automatic raters dispute are kept and flagged for review. |
| Owner and analysts have rated the review sheet | not yet | 0 of 1032 review rows rated (0%; target 80%). |
| Accuracy on real past missions meets the target | not yet | No gold set yet. Add at least 100 past missions to data/routing/eval/gold-missions.jsonl. |

## Capabilities

| Capability | Tools now | Terms | Paraphrases | Doctrinal | Strongest tools |
| --- | --- | --- | --- | --- | --- |
| `geo.country_risk` | 118 | 50 | 5 | 32 | world-intel-mcp/intel_sanctions_search, world-intel-mcp/intel_acled_events, world-intel-mcp/intel_news_feed |
| `gov.federal_documents` | 3 | 13 | 4 | 0 | govinfo-mcp/searchGovInfo, govinfo-mcp/describePackageOrGranule, legismcp/daily-congressional-record |
| `gov.census` | 6 | 14 | 4 | 2 | census-mcp/fetch-aggregate-data, census-mcp/search-data-tables, census-mcp/list-datasets |
| `web.search` | 30 | 19 | 4 | 7 | exa-mcp/web_search_exa, exa-mcp/web_search_advanced_exa, parallel-search-mcp/web_search |
| `web.answer` | 6 | 11 | 3 | 0 | fuse-mcp/deep_research_start, perplexity-mcp/perplexity_ask, perplexity-mcp/perplexity_reason |
| `web.page_read` | 9 | 16 | 4 | 2 | notte-mcp/page_scrape, notte-mcp/scrape_from_html, search1api-mcp/sitemap |
| `web.browser_session` | 40 | 12 | 2 | 0 | rtrvr-mcp/agent, rtrvr-mcp/scrape, rtrvr-mcp/cloud_agent |
| `web.proxy_read` | 35 | 12 | 2 | 0 | notte-mcp/scrape_webpage, notte-mcp/session_start, crawlbase-mcp/crawl |
| `news.events` | 6 | 18 | 4 | 6 | newsmcp/news, newsmcp/check_coverage, news-fact-checker-mcp/fact_check_headline |
| `news.regional` | 5 | 20 | 3 | 11 | newzai/get_full_article, newzai/get_news_by_category, newzai/get_news_by_preference |
| `threat.monitoring` | 75 | 72 | 4 | 46 | worldmonitor/get_natural_disasters, worldmonitor/get_conflict_events, worldmonitor/get_population_exposure |
| `dev.indicators` | 17 | 16 | 3 | 5 | worldbank-data360-mcp/data360_search_indicators, world-intel-mcp/intel_world_bank_indicators, worldbank-data360-mcp/data360_get_data |
| `ops.workspace` | 0 | 11 | 2 | 0 | none yet |
| `corp.filings` | 21 | 18 | 4 | 0 | sec-edgar-xbrlkit/search_filings, world-intel-mcp/intel_sec_filings, yahoo-finance-mcp/get_financial_statement |
| `corp.registry` | 6 | 23 | 3 | 10 | opencorporates-mcp/get_company, opencorporates-mcp/get_company_officers, opencorporates-mcp/get_company_filings |
| `corp.litigation` | 37 | 14 | 3 | 0 | getregdata-mcp/regdata_austria_ediktsdatei, getregdata-mcp/regdata_germany_insolvency, getregdata-mcp/regdata_czech_isir_insolvency |
| `corp.company_data` | 22 | 12 | 2 | 1 | apify-business-mcp/abort-actor-run, apify-business-mcp/apify--rag-web-browser, apify-business-mcp/apify--web-fetch |
| `corp.ad_intelligence` | 40 | 11 | 2 | 0 | rival-ads-api/save-ad, rival-ads-api/create-folder, rival-ads-api/create-monitor |
| `corp.seo_growth` | 16 | 12 | 3 | 0 | tracetify-mcp/backlink_directories, tracetify-mcp/research_backlinks, tracetify-mcp/gsc_overview |
| `people.profiles` | 9 | 32 | 3 | 15 | linkedin-session-mcp/get_company_employees, pearch-mcp/search_company_leads, pearch-mcp/search_people |
| `people.contacts` | 11 | 11 | 3 | 0 | apollo-mcp/apollo_contacts_create, google-people-mcp/search_contacts, google-people-mcp/search_directory_people |
| `people.exposure` | 21 | 12 | 2 | 3 | databroker-optout-mcp/footprint_get_broker, databroker-optout-mcp/footprint_list_brokers, databroker-optout-mcp/footprint_add_person |
| `people.journalists` | 0 | 10 | 2 | 0 | none yet |
| `people.linkedin_actions` | 21 | 11 | 2 | 0 | exa-mcp/linkedin_search_exa, linkedin-session-mcp/connect_with_person, linkedin-session-mcp/get_company_employees |
| `people.prospecting` | 24 | 12 | 2 | 0 | sitebeacon-api/get-crm-lead, sitebeacon-api/list-crm-leads, fuse-mcp/prospect_lists |
| `policy.legislation` | 16 | 15 | 3 | 0 | legismcp/list-recent-bills, legismcp/analyze-bill, legismcp/get-bill |
| `research.preprints` | 20 | 11 | 2 | 0 | arxiv-mcp/export_citations, arxiv-mcp/search_papers, arxiv-mcp/citation_graph |
| `research.biomedical` | 12 | 14 | 2 | 0 | pubmed-mcp/pubmed_search_articles, pubmed-mcp/pubmed_fetch_articles, pubmed-mcp/pubmed_spell_check |
| `research.citations` | 10 | 11 | 2 | 0 | google-scholar-mcp/get_author_profile, google-scholar-mcp/search_author, google-scholar-mcp/get_citations |
| `research.academic_search` | 1 | 11 | 3 | 0 | paperguide-api/search |
| `books.catalog` | 23 | 11 | 2 | 0 | openlibrary-metadata-mcp/openlibrary_search_books, openlibrary-metadata-mcp/openlibrary_get_edition, openlibrary-metadata-mcp/openlibrary_get_cover_url |
| `wiki.internal` | 39 | 11 | 2 | 0 | bookstack-mcp/get_attachments, bookstack-mcp/get_books, bookstack-mcp/get_comments |
| `fin.quotes` | 72 | 14 | 2 | 0 | marketstack-mcp/list_tickers, tiingo-mcp/get_stock_prices, marketstack-mcp/get_ticker_details |
| `fin.technicals` | 39 | 12 | 2 | 0 | alpha-vantage-mcp/STOCH, alpha-vantage-mcp/MACD, alpha-vantage-mcp/RSI |
| `fin.fundamentals` | 25 | 11 | 2 | 0 | mcprice-mcp/earnings_calendar, tiingo-mcp/get_dividends, world-intel-mcp/intel_earnings_calendar |
| `fin.macro` | 13 | 11 | 2 | 0 | equibles-mcp/GetLatestEconomicIndicators, equibles-mcp/GetEconomicIndicator, equibles-mcp/SearchEconomicIndicators |
| `fin.news` | 12 | 10 | 2 | 0 | alpha-vantage-mcp/NEWS_SENTIMENT, tiingo-mcp/get_news, mcprice-mcp/financial_news |
| `crime.statistics` | 16 | 12 | 2 | 0 | fbi-cde-mcp/get_arrest_data, fbi-cde-mcp/get_hate_crime_data, fbi-cde-mcp/get_reference_data |
| `crime.incidents` | 19 | 13 | 2 | 1 | fbi-cde-mcp/get_nibrs_data, fbi-nibrs-mcp/fbi_get_nibrs_breakdown, fbi-nibrs-mcp/fbi_get_agency_offenses |
| `safety.telemetry` | 78 | 26 | 2 | 15 | shadowbroker-mcp/get_telemetry, shadowbroker-mcp/get_slow_telemetry, shadowbroker-mcp/place_pin |
| `integrity.source_credibility` | 5 | 16 | 2 | 5 | cred1-mcp/check_domain, cred1-mcp/batch_check, cred1-mcp/get_categories |
| `integrity.fact_check` | 7 | 25 | 2 | 14 | crewai-fact-verification-mcp/deep_fact_check, news-fact-checker-mcp/fact_check_headline, crewai-fact-verification-mcp/get_history_summary |
| `integrity.research_validation` | 5 | 10 | 2 | 0 | research-validator-mcp/browse_page, research-validator-mcp/evidence_report, research-validator-mcp/list_providers |
| `integrity.mcp_compliance` | 2 | 10 | 2 | 0 | mcp-spec-validator/mcp_compliance_test, mcp-spec-validator/mcp_compliance_explain |
| `social.creators` | 0 | 11 | 2 | 1 | none yet |
| `social.research` | 5 | 44 | 2 | 25 | search1api-mcp/trending, news-fact-checker-mcp/get_trending_topics, localtry-mcp/run_social_research |
| `media.transcription` | 31 | 12 | 2 | 2 | anytospeech-mcp/transcription_create, anytospeech-mcp/transcription_summarize, blitzreels-mcp/media_transcript_get |
| `media.speech` | 20 | 11 | 2 | 0 | narrateai-mcp/generate_narration_script, blitzreels-mcp/generation_voiceover_create, narrateai-mcp/narrate_video_full |
| `media.video` | 38 | 10 | 2 | 0 | blitzreels-mcp/timeline_media_add, blitzreels-mcp/exports_start, blitzreels-mcp/generation_faceless_create |
| `media.render` | 43 | 11 | 2 | 0 | crawlbase-mcp/crawl_screenshot, customjs-api/html-to-pdf, customjs-api/markdown-to-pdf |
| `media.design_extraction` | 18 | 11 | 2 | 0 | miromiro-mcp/extract_design_tokens, miromiro-mcp/extract_svgs, miromiro-mcp/extract_fonts |
| `media.social_content` | 34 | 10 | 2 | 0 | viralsky-mcp/generate_image, pixeldrive-mcp/generate_image, viralsky-api/generate-image |
| `media.voice_practice` | 24 | 10 | 2 | 0 | toughtongue-mcp/create_scenario, toughtongue-mcp/create_scenario_access_token, toughtongue-mcp/create_self_scenario_access_token |

## Providers needing attention

- `chooseflow-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Flow's MCP page documents the connector URL with a token query parameter and lists capabilities, but publishes no tool names, schemas or transport (it only says 'remote connector'). Documented capabilities: search and filter leads and save them to a list; create and manage lists and run outreach; re
- `creator-insights-mcp`: no public tool list; its tools arrive only when TraceGrid connects. No public MCP documentation was found for Creator Insights (creatorinsights.in). Its llms.txt and llms-full.txt never mention MCP, and no registry or directory listing for api.creatorinsights.in/mcp was found. The candidates are similarly named but different products.
- `crime-life-tracker-mcp`: low-confidence match. No project named 'Crime Life Tracker' was found in GitHub or the MCP directories; this is the closest functional match for local/neighbourhood crime incident tracking (the repo is named 'neighborhood' and describes itself as a live crime data MCP plugin with multi-source aggregation by ZIP code). Al
- `libgen-mcp`: blocked in the registry. Blocked in the registry: Library Genesis distributes copyrighted works without authorization. Not researched.
- `localtry-mcp`: TraceGrid withholds or blocks 12 documented tools (create_or_update_crm_record, create_workflow_agent, get_recent_activity, get_workspace_customization_status, get_workspace_overview, list_workspace_versions, ...). 13 tools from Glama's live connector inspection (Streamable HTTP, MCP 2025-11-25). Glama shows parameter names, required flags and defaults but no parameter types or descriptions. Effects follow the published annotations; restore_workspace_version, run_workflow and run_localtry_command are marked de
- `notte-mcp`: low-confidence match. Notte says the hosted server exposes '(almost) every public Notte API route as an MCP tool' and that 'tool names and parameters mirror the API reference', but it publishes no explicit tool list. Names here are the snake_case operationIds from the public OpenAPI document (Notte API 1.9.3, 98 operatio
- `opsbliss-mcp`: no public tool list; its tools arrive only when TraceGrid connects. opsbliss.com/mcp describes OpsBliss as an MCP client: its assistants connect to remote MCP servers via OAuth, a token or a bearer header. No documentation, registry or directory listing was found for an OpsBliss-hosted server at app.opsbliss.com/mcp. OpsBliss is an AI workspace (Analyst, Creator, Bu
- `paperguide-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Paperguide documents its remote MCP server and what it can do, but publishes no tool names or schemas, and no GitHub, npm or MCP-directory listing with a tool list was found. Documented capabilities: search 200M+ papers (10 credits) with filters for year, minimum citations, open access and PDF avail
- `pressranger-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Press Ranger documents its remote MCP server (Claude, ChatGPT and Codex setup; Codex setup says to choose Streamable HTTP) and what it can do, but publishes no tool names or schemas. Documented capabilities: list, create and update companies; list and read press releases; create drafts with photos a
- `rtrvr-mcp`: TraceGrid withholds or blocks 5 documented tools (act_on_tab, planner, schedule, take_page_action, upload_file). Tool list and parameters from the official /mcp docs (Available Tools & Aliases plus the TypeScript parameter sketch). The same endpoint also accepts a plain HTTP POST of {tool, params}. Omitted: user_function (user-defined tools created in Cloud and run in the extension sandbox, each with custom pa
- `scrapecreators-mcp`: no public tool list; its tools arrive only when TraceGrid connects. ScrapeCreators documents a remote MCP server that turns every API endpoint into a tool (110+ endpoints across 27+ platforms, later stated as 180+ across 30+), but it does not publish the tool names; the tool set mirrors the REST API described by its OpenAPI document (/openapi.json). The official CLI
- `sitebeacon-api`: TraceGrid withholds or blocks 1 documented tools (website-audit).
