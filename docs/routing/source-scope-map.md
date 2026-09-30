# Source Scope in the Mission Tool Map

Each Mission Tool Map row now records which intake Source Scope inputs its tool collects, so a mission's selected inputs
lead straight to the tools that can collect them. Code lives in `lib/tracegrid/gridlock/source-scope.ts`.

## Fields

| Field | Type | Values |
| --- | --- | --- |
| `Source_Scope` (`fldSourceScopeInput`) | multiple select | The 32 inputs exactly as the intake screen labels them, from Facebook to Media & industry journals |
| `Source_Reach` (`fldSourceScopeReach`) | single select | `Direct`: built for that platform or source class. `Broad`: a general web collector that reaches the input's public pages |
| `Abstract_MCP_Category` (`fldAbstrMcpCategory`) | single select | GRIDLOCK's twelve categories, including `REFERENCE_HOLDINGS` |

The sync creates the fields if they are missing and fills every row. As with the category, a Source Scope value set in the
table wins over the computed one, so an administrator can add a tool to an input without a code change.
`pnpm gridlock:migrate-tool-map --remap-sources` recomputes the values.

## How a tool is mapped

1. Account, credit, usage, health and similar tools, and tools that create, update, send, schedule or generate, collect no input.
2. A tool whose own name names a platform lists that platform, directly. Examples are `v1_tiktok_search_keyword` and `fetch_x_profile`.
3. Other tools follow a reviewed rule for their provider:
   - **General web collectors, Broad:** rtrvr (`cloud_scrape`, `cloud_agent`, `scrape`, `agent`), Notte (`browser_scrape`, `browser_observe`, `browser_screenshot`), CustomJS (`customjs_scrape_html`, `customjs_screenshot`), Search1API (`search`, `crawl`, `sitemap`), and the web search services (Exa, Parallel, Keenable, Perplexity, Tavily, Brave web search, Crawlbase, Bright Data search and scrape, Apify's web browser, Google search through Scrape Creators). They list every open-web input, plus the public pages of Mastodon, VK and Weibo.
   - **News, Direct:** Brave news search and Search1API `news` (national, local and trade media), NewsMCP (national media), NewzAI (national and local media), and the native Google Fact Check search (national media).
   - **Scholarly, Direct:** PubMed readers, Springer Nature, arXiv and Paperguide search (Academic journals).
   - **Government, Direct:** FBI Crime Data, FBI Crime Data Explorer, GovInfo and LegisMCP (US government releases).
   - **Intelligence, Direct:** Off-Nadir Delta briefs, analyst results, developments, signals and entities, and World Monitor feeds (Intelligence reports).
   - **LinkedIn, Direct:** Connect Safely search and detail tools.
4. Private messaging (Discord, WhatsApp, Signal, WeChat, LINE) is never mapped. Scrape Creators' Telegram tools list Telegram, but Telegram is one of TraceGrid's unauthorized sources, so GRIDLOCK never binds a tool for it.

**Vague inputs** name a class of publisher rather than a platform: Intelligence reports, Think tanks, Web, US government
releases, Foreign government releases, and Media & industry journals. Each one is served by a general web collector in
addition to any direct tool.

Record research (a7) collects intelligence reports, think tanks and government releases. It now holds rtrvr, Notte and
CustomJS beside Search1API. Public page collection (a3) now holds Search1API beside rtrvr, Notte and CustomJS.

## How assignment uses it

- **GRIDLOCK:** When the intake selects inputs, `routeMission` also binds every connected row that lists one, after the
  resolved categories, with direct rows before broad ones. `gridlock.sources` reports, for each input, how many connected tools
  collect it directly and broadly. An input no connected tool collects becomes a routing gap. Intakes with no selected input
  route exactly as before, so the gold standard is unchanged.
- **Planner:** Each catalog tool carries its `sources` and `reach`, and the selection rule tells the planner to assign each
  selected input to a tool that lists it, direct first, and to use a broad web collector for vague inputs.
- **GRIDLOCK source coverage:** After the proposal, every selected input that a designed collector searches gets a task on a
  tool that collects it if no task already does. A vague input also gets a broad web collector. The choice is ordered: direct
  first, then an agent the proposal already tasked, then GRIDLOCK's category order, the mission's own words, the reader the map
  calls primary, search tools before single-page readers, then catalog order. Containment still refuses tools first. These
  tasks count toward the 15-tool limit and split ops.

## Live review, 29 September 2026

The runtime journal (revision 1367) holds 49 MCP and API connections: 32 connected with 582 usable tools, and 17 not
configured or waiting on authentication (Apify, Apollo, BlitzReels, Crawlbase, Equibles, Fuse, GovInfo, LegisMCP,
LocalTry, NewzAI, OpsBliss, Paperguide MCP, Pearch, Perplexity, Press Ranger, ViralSky and World Monitor).

The live Mission Tool Map had 735 rows for 547 tools. 506 rows had no category, 188 rows repeated a key, and the category
field lacked `REFERENCE_HOLDINGS`. Three defects caused this, and all three are fixed here:

- The deployed sync read only the first 500 rows, so it added a copy of every later tool on each run.
- Its stale-row delete sent `recordIds` as one comma-separated value, which Teable rejects with a 400.
- Choice and NOT NULL changes were sent as a field PATCH. Teable answers that with an empty 200 and changes nothing; only
  `PUT …/field/{id}/convert` changes them.

`pnpm gridlock:migrate-tool-map --defer-required --sync` was then run against the live table. It now has 593 rows, one per
tool, and every row has a category. `REFERENCE_HOLDINGS` is a choice, and 287 rows list at least one input: 262 Direct and
25 Broad. The category stays optional until the app runs this code, because the deployed version still creates rows without
it. Until then, each live mission run on the deployed version adds copies of the rows after its 500-row window; the first
sync on this code removes them.

Coverage with the connected tools, where "usable" means tools a designed collector holds that mission containment allows:

| Input | Designed collectors | Direct tools | Broad tools | Usable by a designed collector | Direct providers | Broad providers |
| --- | --- | --- | --- | --- | --- | --- |
| Facebook | a4 | 27 | 0 | 21 | creator-insights-mcp, scrapecreators-mcp | — |
| Instagram | a4 | 40 | 0 | 27 | creator-insights-mcp, scrapecreators-mcp | — |
| X | a4 | 12 | 0 | 5 | creator-insights-mcp, scrapecreators-mcp | — |
| Threads | a4 | 10 | 0 | 6 | creator-insights-mcp, scrapecreators-mcp | — |
| Bluesky | a4 | 6 | 0 | 2 | creator-insights-mcp, scrapecreators-mcp | — |
| TikTok | a4 | 52 | 0 | 44 | creator-insights-mcp, scrapecreators-mcp | — |
| YouTube | a4 | 34 | 1 | 26 | creator-insights-mcp, scrapecreators-mcp | brave-search-api |
| LinkedIn | a4, a5, a7 | 16 | 0 | 8 | creator-insights-mcp, scrapecreators-mcp | — |
| Reddit | a4 | 14 | 0 | 6 | creator-insights-mcp, scrapecreators-mcp | — |
| Snapchat | a4 | 3 | 0 | 2 | scrapecreators-mcp | — |
| Pinterest | a4 | 4 | 0 | 4 | scrapecreators-mcp | — |
| Discord | none (private) | 0 | 0 | 0 | — | — |
| Telegram | none (private) | 3 | 0 | 0 | scrapecreators-mcp | — |
| WhatsApp | none (private) | 0 | 0 | 0 | — | — |
| Signal | none (private) | 0 | 0 | 0 | — | — |
| Twitch | a4 | 4 | 0 | 4 | scrapecreators-mcp | — |
| Mastodon | a4 | 0 | 21 | 1 | — | the general web collectors |
| WeChat | none (private) | 0 | 0 | 0 | — | — |
| Weibo | a4 | 0 | 21 | 1 | — | the general web collectors |
| VK | a4 | 0 | 21 | 1 | — | the general web collectors |
| LINE | a4 | 0 | 0 | 0 | — | — |
| US national media | a3 | 5 | 21 | 26 | search1api-mcp, newsmcp, brave-search-api | the general web collectors |
| Foreign national media | a3 | 5 | 21 | 26 | search1api-mcp, newsmcp, brave-search-api | the general web collectors |
| US local media | a3 | 2 | 21 | 23 | search1api-mcp, brave-search-api | the general web collectors |
| Foreign local media | a3 | 2 | 21 | 23 | search1api-mcp, brave-search-api | the general web collectors |
| Think tanks | a7 | 0 | 21 | 20 | — | the general web collectors |
| Academic journals | a7 | 12 | 21 | 32 | paperguide-api, pubmed-mcp, arxiv-api, springer-meta-api, springer-openaccess-api | the general web collectors |
| Web | a3, a5, a7 | 0 | 24 | 24 | — | the general web collectors |
| Intelligence reports | a7 | 9 | 21 | 29 | off-nadir-delta-mcp | the general web collectors |
| US government releases | a7 | 4 | 21 | 24 | fbi-crime-mcp | the general web collectors |
| Foreign government releases | a7 | 0 | 21 | 20 | — | the general web collectors |
| Media & industry journals | a3, a7 | 2 | 21 | 23 | search1api-mcp, brave-search-api | the general web collectors |

The general web collectors are rtrvr MCP and Agent API, Notte, CustomJS, Search1API, Google search through Scrape Creators,
Exa, Parallel, Keenable and Brave web search.

Known limits:

- Mission containment reads words such as "post", "tweet", "comment" and "follow" in a tool name as outbound actions when
  the tool's effect is unknown, which is true of most discovered MCP tools. Readers of posts, tweets and comments are
  therefore refused for mission workers, and social collection uses search, profile, community and transcript tools. That rule
  is owner-locked and unchanged.
- LINE has no connected tool. Mastodon, VK and Weibo are reached only by a broad Google search that public social monitoring
  (a4) holds.
