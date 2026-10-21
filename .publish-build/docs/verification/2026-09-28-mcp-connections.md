# MCP connection verification — September 28, 2026

The owner asked to connect the recent Cursor MCP additions and identify any remaining API keys, using the attached 67-server inventory. This verification used the code delivered to TraceGrid, current app credential-grant metadata, and the authenticated administrator connection-management APIs. Catalog entries and the attachment's “connected” labels were not treated as proof of a live connection.

## Result

- The delivered catalog implements **37 MCP providers and 8 REST providers**. Sixteen of the attachment's 45 planned MCP entries are implemented; 29 are absent from this delivered catalog. The attachment's blocked entry remains absent.
- Before this request, only **12 MCP entries were saved**: 10 marked Connected, Paperguide requiring authentication, and ViralSky not configured. Four REST entries were already connected.
- Added the **25 missing MCP entries**, individually through the existing administrator Add connection route. All 37 implemented MCPs now have saved configurations. Required-key and separate-token entries remain visibly pending authentication.
- **Ten newly added connections passed live MCP initialization and tool discovery**, registering **396 available tool contracts**. Six used no credential; four used existing app-granted secrets. No secret was created, rotated, replaced or printed.
- The saved registry now reports **20 Connected MCP providers**, **17 awaiting credentials**, and the same four Connected REST providers. The ten previously Connected MCPs retained their prior health records; they were not re-probed during this request.

| Newly connected MCP | Authentication used | Discovered available tools |
| --- | --- | ---: |
| PixelDrive | Existing `PIXEL_DRIVE_API_KEY` grant | 26 |
| Rival Ads | Existing `RIVAL_ADDS_API_KEY` grant | 24 |
| Tracetify | Existing `TRACETIFY_API_KEY` grant | 16 |
| ScrapeCreators | Existing `SCRAPE_CREATORS_API_KEY` grant | 184 |
| Exa | Public free tier | 2 |
| Parallel Search | Public free tier | 2 |
| NewsMCP | Public free tier | 5 |
| World Bank Data360 | Public, no credential | 16 |
| PubMed | Public, no credential | 11 |
| Open Library | Public, no credential | 10 |

Optional `EXA_API_KEY`, `PARALLEL_API_KEY` and `NEWSMCP_API_KEY` grants are not needed for the connections verified above. Their free-tier limits still apply.

## Credentials still required

Create or select these secrets in Teable's secure credential interface and grant them to **TraceGrid** under the exact alias shown. Do not place their values in source files, reports or chat. The secure credential-request tool was not exposed in this session, so no credential card could be opened. Discovery cannot complete for these providers until their required credentials are available to the app.

| Required app alias | MCP provider | Credential source / requirement |
| --- | --- | --- |
| `DATA_GOV_API_KEY` | GovInfo and LegisMCP | Free [api.data.gov key](https://api.data.gov/signup/); one key serves both |
| `PERPLEXITY_API_KEY` | Perplexity | Perplexity API Portal; uses API credits |
| `WORLDMONITOR_API_KEY` | World Monitor | World Monitor Pro or API plan |
| `NEWZAI_API_KEY` | NewzAI | Provider-issued agent key; provider documentation lists admin@newzai.ai. No email was sent. |
| `CRAWLBASE_TOKEN` | Crawlbase | Crawlbase dashboard, normal token |
| `APIFY_TOKEN` | Apify | Console → Settings → API & Integrations |
| `PEARCH_API_KEY` | Pearch | Pearch dashboard |
| `APOLLO_API_KEY` | Apollo | Master API key; scoped keys are refused |
| `EQUIBLES_API_KEY` | Equibles | [Equibles API-key dashboard](https://equibles.com/dashboard/apikeys) |
| `VIRALSKY_API_KEY` | ViralSky | ViralSky API settings; this older entry also lacks its required grant |

The first nine aliases serve ten new MCP additions. ViralSky is an older missing-key entry. A grant must be available in the running deployment's environment before direct key-backed discovery works; granting a key alone does not run discovery or authorize provider operations.

**Separate OAuth/access tokens:** Paperguide MCP, LocalTry, Fuse, Press Ranger, BlitzReels and OpsBliss need authorization through their documented provider flow and token configuration in TraceGrid. Paperguide REST remains connected through its separate API key. Existing secrets named for Fuse, Press Ranger or BlitzReels were not substituted for their separate MCP token requirements.

## Attachment entries not implemented in the delivered catalog

These 29 entries cannot be made connected simply by adding a key; their reviewed integration implementations must first be delivered:

`world-intel-mcp`, `census-mcp`, `sec-edgar-xbrlkit`, `opencorporates-mcp`, `getregdata-mcp`, `google-people-mcp`, `herohunt-mcp`, `linkedin-session-mcp`, `databroker-optout-mcp`, `arxiv-mcp`, `google-scholar-mcp`, `open-library-engine-mcp`, `lobehub-biblio-mcp`, `bookstack-mcp`, `mcprice-mcp`, `yahoo-finance-mcp`, `alpha-vantage-mcp`, `tiingo-mcp`, `marketstack-mcp`, `fbi-cde-mcp`, `fbi-nibrs-mcp`, `shadowbroker-mcp`, `crime-life-tracker-mcp`, `cred1-mcp`, `news-fact-checker-mcp`, `crewai-fact-verification-mcp`, `research-validator-mcp`, `simple-fact-checker-mcp`, `mcp-spec-validator`.

The attachment's PR/source claims were not independently established as merged. No alternate GitHub connection, remote push, source merge, or Cursor message was used.

## Verification and preservation

Connection management ran through an authenticated administrator Preview session using the normal same-origin APIs, not a fabricated identity or direct journal edit. The app's shared durable registry holds the results, so the existing published app can read these configurations. No runtime source change or new publication was needed for the successful connections.

The 25 Add requests and ten Test requests returned HTTP 200. Tests used MCP `initialize` and `tools/list`, with the SDK's normal session notifications and cleanup. They did not call provider tools, run paid searches or generation jobs, create agent tasks, send messages, or launch missions.

Checksums before and after discovery matched for the four explicit grants, 12 agents, 11 missions, 14 tasks, 14 invocations, 14 handoffs, 79 cognitive runs, 10 Conductor runs, 47 source retrievals, empty evidence list and blank active-mission selection. The computed provider-access display changed because it includes newly discovered tool titles; no grant or access-management command was issued.

The existing provider setup, direct transport, MCP, OAuth, customer-boundary and seven governance-lock suites passed: **105 tests, zero failures**. `git diff --check` passed. No runtime source or governance hash was changed; the previously approved owner notice was restored after generated-guide refresh removed it.

API keys remain server-side. Missing credentials remain pending. Discovery establishes protocol connectivity and available schemas, not proof that every provider operation will succeed or that a mission has permission to execute it. Existing scope, tool, approval and governance checks continue to apply.
