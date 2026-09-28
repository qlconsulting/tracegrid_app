# GRIDLOCK routing lexicon report

Lexicon version `d019e4913ebd`. Not approved for use yet: see the gates below.

- Capabilities: 53; routing terms: 1765 (766 calibrated, 643 curated, 299 doctrine, 57 documented); anti terms: 11
- Doctrinal terms: 176 entries with 330 forms; action classes: 20 with 231 verbs
- Providers profiled: 75, including 8 reviewed REST APIs from the app's contracts; tools profiled: 1225
- Documented tools TraceGrid withholds or blocks, left out: 39; account-management tools left unrouted: 43
- Tool-mined candidate terms awaiting review: 22714; plumbing terms dropped: 29
- Review sheet rows: 1060
- Identifier patterns: arxiv_id, bill_number, cik, doi, email, isbn, linkedin_url, pmid, ticker

## Gates

| Gate | Result | Detail |
| --- | --- | --- |
| Learning safeguards reviewed on this run | pass | The code's learning thresholds match the word and methodology policy (data/routing/policy.json) and stay within its limits. |
| The lexicon is independent of the tool catalog | pass | Rebuilt with no tools at all, the lexicon keeps the same version: tools change only which tools serve a capability. |
| Every connected tool maps to a capability | not yet | 45 connected providers; 6 without a tool list (chooseflow-mcp, creator-insights-mcp, opsbliss-mcp, paperguide-mcp, pressranger-mcp, scrapecreators-mcp); 0 unmapped tools. |
| Every capability has enough rated terms, including paraphrases | pass | At least 10 kept terms and 2 paraphrases each. Short: none. |
| No heavy term spans unrelated domains | pass | Terms weighted 3 or more in two domains: none. |
| Reviewers agree on every kept term | pass | 0 reviewed pairs whose reviewers disagree were left out; 0 curated or doctrinal terms the automatic raters dispute are kept and flagged for review. |
| Owner and analysts have rated the review sheet | not yet | 0 of 1060 review rows rated (0%; target 80%). |
| Accuracy on real past missions meets the target | not yet | No gold set yet. Add at least 100 past missions to data/routing/eval/gold-missions.jsonl. |

## Capabilities

| Capability | Tools now | Terms | Paraphrases | Doctrinal | Strongest tools |
| --- | --- | --- | --- | --- | --- |
| `geo.country_risk` | 113 | 109 | 5 | 63 | world-intel-mcp/intel_sanctions_search, world-intel-mcp/intel_instability_index, world-intel-mcp/intel_military_surge |
| `gov.federal_documents` | 3 | 24 | 4 | 0 | govinfo-mcp/searchGovInfo, govinfo-mcp/describePackageOrGranule, legismcp/daily-congressional-record |
| `gov.census` | 6 | 39 | 4 | 2 | census-mcp/fetch-aggregate-data, census-mcp/search-data-tables, census-mcp/list-datasets |
| `web.search` | 29 | 25 | 4 | 7 | exa-mcp/web_search_exa, exa-mcp/web_search_advanced_exa, parallel-search-mcp/web_search |
| `web.answer` | 6 | 20 | 3 | 0 | fuse-mcp/deep_research_start, perplexity-mcp/perplexity_ask, perplexity-mcp/perplexity_reason |
| `web.page_read` | 7 | 24 | 4 | 2 | notte-mcp/page_scrape, notte-mcp/scrape_from_html, search1api-mcp/sitemap |
| `web.browser_session` | 46 | 32 | 2 | 0 | rtrvr-mcp/agent, rtrvr-mcp/scrape, notte-mcp/scrape_webpage |
| `web.proxy_read` | 33 | 38 | 2 | 0 | sec-edgar-xbrlkit/information_block, notte-mcp/session_start, crawlbase-mcp/crawl |
| `news.events` | 10 | 31 | 4 | 7 | newsmcp/news, newzai/get_news_headlines, newsmcp/check_coverage |
| `news.regional` | 5 | 31 | 3 | 11 | newzai/get_full_article, newzai/get_news_by_category, newzai/get_news_by_preference |
| `threat.monitoring` | 68 | 125 | 4 | 75 | worldmonitor/get_natural_disasters, worldmonitor/get_conflict_events, world-intel-mcp/intel_unrest_events |
| `dev.indicators` | 16 | 39 | 3 | 7 | worldbank-data360-mcp/data360_search_indicators, world-intel-mcp/intel_world_bank_indicators, worldbank-data360-mcp/data360_get_disaggregation |
| `ops.workspace` | 2 | 30 | 2 | 0 | shadowbroker-mcp/run_playbook, rival-ads-mcp/list_workspaces |
| `corp.filings` | 65 | 30 | 4 | 0 | equibles-mcp/GetIpoDetails, sec-edgar-xbrlkit/search_filings, world-intel-mcp/intel_sec_filings |
| `corp.registry` | 8 | 43 | 3 | 11 | opencorporates-mcp/get_company, getregdata-mcp/regdata_poland_kyb_check, opencorporates-mcp/get_company_officers |
| `corp.litigation` | 36 | 38 | 3 | 0 | getregdata-mcp/regdata_austria_ediktsdatei, getregdata-mcp/regdata_germany_insolvency, getregdata-mcp/regdata_czech_isir_insolvency |
| `corp.company_data` | 14 | 17 | 2 | 1 | apify-business-mcp/abort-actor-run, apify-business-mcp/apify--web-fetch, apify-business-mcp/call-actor |
| `corp.ad_intelligence` | 39 | 27 | 2 | 0 | rival-ads-api/list-saved-ads, rival-ads-mcp/list_library_ads, rival-ads-api/workspace |
| `corp.seo_growth` | 20 | 29 | 3 | 0 | tracetify-mcp/research_keyword_volume, tracetify-mcp/research_backlinks, tracetify-mcp/backlink_directories |
| `people.profiles` | 8 | 49 | 3 | 21 | pearch-mcp/search_people, linkedin-session-mcp/get_company_employees, pearch-mcp/search_company_leads |
| `people.contacts` | 8 | 17 | 3 | 0 | google-people-mcp/search_contacts, google-people-mcp/search_directory_people, apollo-mcp/apollo_mixed_people_api_search |
| `people.exposure` | 21 | 24 | 2 | 3 | databroker-optout-mcp/footprint_google_dork, databroker-optout-mcp/footprint_removal_status, databroker-optout-mcp/footprint_verify_removals |
| `people.journalists` | 0 | 21 | 2 | 0 | none yet |
| `people.linkedin_actions` | 21 | 23 | 2 | 0 | exa-mcp/linkedin_search_exa, linkedin-session-mcp/connect_with_person, linkedin-session-mcp/get_company_employees |
| `people.prospecting` | 24 | 28 | 2 | 0 | sitebeacon-api/get-crm-lead, sitebeacon-api/list-crm-leads, fuse-mcp/campaigns |
| `policy.legislation` | 17 | 33 | 3 | 0 | legismcp/analyze-bill, legismcp/get-bill, legismcp/list-house-votes |
| `research.preprints` | 20 | 23 | 2 | 1 | arxiv-mcp/export_citations, world-intel-mcp/intel_arxiv_papers, arxiv-mcp/citation_graph |
| `research.biomedical` | 12 | 31 | 2 | 2 | pubmed-mcp/pubmed_search_articles, pubmed-mcp/pubmed_fetch_articles, pubmed-mcp/pubmed_fetch_fulltext |
| `research.citations` | 11 | 20 | 2 | 0 | google-scholar-mcp/get_author_profile, google-scholar-mcp/get_citations, google-scholar-mcp/search_author |
| `research.academic_search` | 1 | 30 | 3 | 1 | paperguide-api/search |
| `books.catalog` | 23 | 25 | 2 | 0 | openlibrary-metadata-mcp/openlibrary_get_cover_url, openlibrary-metadata-mcp/openlibrary_get_edition, open-library-engine-mcp/get_book_cover |
| `wiki.internal` | 41 | 22 | 2 | 0 | bookstack-mcp/get_attachments, bookstack-mcp/get_books, bookstack-mcp/get_comments |
| `fin.quotes` | 123 | 30 | 2 | 0 | marketstack-mcp/list_tickers, tiingo-mcp/get_forex_quote, tiingo-mcp/get_forex_quotes |
| `fin.technicals` | 43 | 28 | 2 | 0 | alpha-vantage-mcp/STOCH, alpha-vantage-mcp/MACD, alpha-vantage-mcp/RSI |
| `fin.fundamentals` | 76 | 35 | 2 | 0 | equibles-mcp/ScreenStocks, equibles-mcp/GetDividendHistory, equibles-mcp/GetMarketWide13FActivity |
| `fin.macro` | 12 | 29 | 2 | 0 | equibles-mcp/GetEconomicIndicator, equibles-mcp/SearchEconomicIndicators, equibles-mcp/GetLatestEconomicIndicators |
| `fin.news` | 12 | 31 | 2 | 0 | mcprice-mcp/news_sentiment_score, alpha-vantage-mcp/NEWS_SENTIMENT, tiingo-mcp/get_news |
| `crime.statistics` | 18 | 27 | 2 | 0 | fbi-cde-mcp/get_arrest_data, fbi-cde-mcp/get_hate_crime_data, fbi-cde-mcp/get_crime_trends |
| `crime.incidents` | 17 | 41 | 2 | 13 | fbi-cde-mcp/get_nibrs_data, fbi-nibrs-mcp/fbi_get_nibrs_breakdown, fbi-nibrs-mcp/fbi_get_agency_offenses |
| `safety.telemetry` | 79 | 63 | 2 | 22 | shadowbroker-mcp/find_flights, shadowbroker-mcp/find_entity, shadowbroker-mcp/get_entity_profile |
| `integrity.source_credibility` | 5 | 31 | 2 | 5 | cred1-mcp/check_domain, cred1-mcp/batch_check, cred1-mcp/get_categories |
| `integrity.fact_check` | 7 | 43 | 2 | 15 | news-fact-checker-mcp/fact_check_headline, crewai-fact-verification-mcp/deep_fact_check, simple-fact-checker-mcp/fact_check |
| `integrity.research_validation` | 5 | 31 | 2 | 1 | research-validator-mcp/browse_page, research-validator-mcp/evidence_report, research-validator-mcp/list_providers |
| `integrity.mcp_compliance` | 2 | 25 | 2 | 0 | mcp-spec-validator/mcp_compliance_test, mcp-spec-validator/mcp_compliance_explain |
| `social.creators` | 0 | 25 | 2 | 1 | none yet |
| `social.research` | 5 | 66 | 2 | 26 | news-fact-checker-mcp/get_trending_topics, search1api-mcp/trending, localtry-mcp/run_social_research |
| `media.transcription` | 29 | 26 | 2 | 2 | narrateai-mcp/transcribe_and_translate, anytospeech-mcp/transcription_create, anytospeech-mcp/transcription_summarize |
| `media.speech` | 10 | 20 | 2 | 0 | narrateai-mcp/generate_narration_script, anytospeech-mcp/voice_clone, blitzreels-mcp/generation_voiceover_create |
| `media.video` | 38 | 24 | 2 | 0 | blitzreels-mcp/timeline_media_add, blitzreels-mcp/exports_start, blitzreels-mcp/generation_faceless_create |
| `media.render` | 43 | 24 | 2 | 0 | crawlbase-mcp/crawl_screenshot, customjs-api/html-to-pdf, customjs-api/markdown-to-pdf |
| `media.design_extraction` | 18 | 26 | 2 | 0 | miromiro-mcp/extract_design_tokens, miromiro-mcp/extract_brand, miromiro-mcp/extract_svgs |
| `media.social_content` | 34 | 21 | 2 | 0 | viralsky-mcp/generate_thread, viralsky-api/generate-thread, viralsky-mcp/generate_image |
| `media.voice_practice` | 25 | 22 | 2 | 0 | toughtongue-mcp/create_scenario, toughtongue-mcp/create_scenario_access_token, toughtongue-mcp/create_self_scenario_access_token |

## Providers needing attention

- `apify-business-mcp`: TraceGrid withholds or blocks 5 documented tools (create-actor-task, publish-actor-task, report-problem, unpublish-actor-task, update-actor-task). The TraceGrid entry names the Apify MCP server itself: business-entity lookups work by running Store Actors (registry and KYB scrapers) through call-actor or through dedicated Actor tools. By default the server loads the actors and docs tools plus the apify/rag-web-browser and apify/web-fetch Actor
- `apollo-mcp`: TraceGrid withholds or blocks 3 documented tools (apollo_contacts_create, apollo_emailer_campaigns_add_contact_ids, apollo_emailer_campaigns_remove_or_stop_contact_ids). This is Apollo.io's official first-party hosted server (official MCP registry name io.github.apolloio/apollo-mcp, v0.1.1). The server is closed source and its tool schemas are not published. The 12 tool names are the underlying Apollo tools confirmed in the official plugin repo. Parameter keys come
- `chooseflow-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Flow's MCP page documents the connector URL with a token query parameter and lists capabilities, but publishes no tool names, schemas or transport (it only says 'remote connector'). Documented capabilities: search and filter leads and save them to a list; create and manage lists and run outreach; re
- `crawlbase-mcp`: TraceGrid withholds or blocks 2 documented tools (storage_bulk_delete, storage_delete). Official Crawlbase server (Node, @modelcontextprotocol/sdk). The 9 tools and their input schemas were parsed statically from the ListTools handler in src/mcp-server.js on main, which matches npm @crawlbase/mcp 1.3.0 (latest) and the docs' list of three crawl tools plus six storage tools. The crawlba
- `creator-insights-mcp`: no public tool list; its tools arrive only when TraceGrid connects. No public MCP documentation was found for Creator Insights (creatorinsights.in). Its llms.txt and llms-full.txt never mention MCP, and no registry or directory listing for api.creatorinsights.in/mcp was found. The candidates are similarly named but different products.
- `crime-life-tracker-mcp`: low-confidence match. No project named 'Crime Life Tracker' was found in GitHub or the MCP directories; this is the closest functional match for local/neighbourhood crime incident tracking (the repo is named 'neighborhood' and describes itself as a live crime data MCP plugin with multi-source aggregation by ZIP code). Al
- `equibles-mcp`: TraceGrid withholds or blocks 8 documented tools (AddPortfolioLot, ClosePortfolioLot, CreateMyPortfolio, DeleteMyPortfolio, RemovePortfolioLot, ReportProblem, ...). Official hosted Equibles MCP server. The tool list comes from the server's own anonymous tools/list on 2026-09-28: economic indicators and calendars, market data, equities, funds and ETFs, institutional holdings, filings, congressional trades, portfolio tools and feedback tools. Data calls need an A
- `libgen-mcp`: blocked in the registry. Blocked in the registry: Library Genesis distributes copyrighted works without authorization. Not researched.
- `localtry-mcp`: TraceGrid withholds or blocks 12 documented tools (create_or_update_crm_record, create_workflow_agent, get_recent_activity, get_workspace_customization_status, get_workspace_overview, list_workspace_versions, ...). 13 tools from Glama's live connector inspection (Streamable HTTP, MCP 2025-11-25). Glama shows parameter names, required flags and defaults but no parameter types or descriptions. Effects follow the published annotations; restore_workspace_version, run_workflow and run_localtry_command are marked de
- `newzai`: TraceGrid withholds or blocks 3 documented tools (set_user_preferences, set_user_settings, update_user_preferences). Hosted server with no public source repository. Tool names, descriptions, input schemas and annotations come from Glama's connector inspection of the live server (discoveredTools embedded in the connector page; transport Streamable HTTP, verified, last tested 2026-09-27). The live server exposes 10
- `notte-mcp`: low-confidence match. Notte says the hosted server exposes '(almost) every public Notte API route as an MCP tool' and that 'tool names and parameters mirror the API reference', but it publishes no explicit tool list. Names here are the snake_case operationIds from the public OpenAPI document (Notte API 1.9.3, 98 operatio
- `opsbliss-mcp`: no public tool list; its tools arrive only when TraceGrid connects. opsbliss.com/mcp describes OpsBliss as an MCP client: its assistants connect to remote MCP servers via OAuth, a token or a bearer header. No documentation, registry or directory listing was found for an OpsBliss-hosted server at app.opsbliss.com/mcp. OpsBliss is an AI workspace (Analyst, Creator, Bu
- `paperguide-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Paperguide documents its remote MCP server and what it can do, but publishes no tool names or schemas, and no GitHub, npm or MCP-directory listing with a tool list was found. Documented capabilities: search 200M+ papers (10 credits) with filters for year, minimum citations, open access and PDF avail
- `pressranger-mcp`: no public tool list; its tools arrive only when TraceGrid connects. Press Ranger documents its remote MCP server (Claude, ChatGPT and Codex setup; Codex setup says to choose Streamable HTTP) and what it can do, but publishes no tool names or schemas. Documented capabilities: list, create and update companies; list and read press releases; create drafts with photos a
- `rtrvr-mcp`: TraceGrid withholds or blocks 5 documented tools (act_on_tab, planner, schedule, take_page_action, upload_file). Tool list and parameters from the official /mcp docs (Available Tools & Aliases plus the TypeScript parameter sketch). The same endpoint also accepts a plain HTTP POST of {tool, params}. Omitted: user_function (user-defined tools created in Cloud and run in the extension sandbox, each with custom pa
- `scrapecreators-mcp`: no public tool list; its tools arrive only when TraceGrid connects. ScrapeCreators documents a remote MCP server that turns every API endpoint into a tool (110+ endpoints across 27+ platforms, later stated as 180+ across 30+), but it does not publish the tool names; the tool set mirrors the REST API described by its OpenAPI document (/openapi.json). The official CLI
- `sitebeacon-api`: TraceGrid withholds or blocks 1 documented tools (website-audit).
