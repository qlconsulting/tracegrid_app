# Research provider integration — 2026-09-29

The owner requested FUSE API capabilities alongside MCP tools, Bright Data with five selected groups, Value Add VC, Tavily, LocalTry, and Connect Safely API/MCP. This change is saved for Preview. It does not publish, configure live provider connections, create permanent agent grants, or launch collection.

## Included capabilities

| Provider | Integration | Verification and limits |
| --- | --- | --- |
| FUSE API | 22 reviewed operations: identity, prospect/company search and filters, autocomplete, stored lists/rows/columns, contact resolution/activity/primary updates, bounded enrichment, research provider list/start/list/status/report/events/cancel | Actual adapter authenticated with Basic `base64(API_TOKEN:)` and read `/api/v1/business/me`. Individual paid/search/write endpoints were not invoked. Research starts are asynchronous; a run ID is not a completed report. Research quota is 30 requests/minute and 1,000/day. |
| Bright Data MCP | Hosted `/mcp` HTTP counterpart of the supplied `/sse` URL; server-owned `advanced_scraping,social,finance,business,research` groups | Actual adapter initialized and discovered the account catalog. It returned seven tools; six passed the reviewed allowlist, including the non-collection `session_stats` probe. Thus five collection tools are currently usable after explicit setup/check. The social/finance/business/research tools documented by Bright Data were not exposed in this account response. Their cause/entitlement requirements were not established. |
| Value Add VC MCP | Eleven documented company/investor/funding/filing/Pulse reads | Actual adapter initialized and discovered all eleven tools without credentials. Curated coverage is not exhaustive; cite returned record URLs/dates. Provider cap: 300 requests/hour/IP, counting each batch message. |
| Tavily MCP | Hosted search, extraction, crawl, map and research | Actual adapter initialized and discovered all five tools with the existing Bearer key. No local npx process or placeholder credential. Research calls may exceed the bounded request deadline and are not retried on uncertainty. |
| LocalTry MCP | Existing `run_social_research` retained | Published source confirms workspace-scoped OAuth. The existing API-named secret cannot replace OAuth. No OAuth grant was supplied or changed; discovery/execution was not attempted. Research persists in that workspace and remains a write. |
| Connect Safely API | Twelve operations: account listing, companies/groups and details, people search/alias/V2, geo, schools, service categories and post search V2 | Actual adapter authenticated and read `/linkedin/accounts` with the existing REST key. No LinkedIn search or outbound action was invoked. Account listing is only a connection probe. |
| Connect Safely MCP | Separate fixed endpoint and credential, search/detail tool-name filtering | Supplied MCP key saved as the separate app-granted `CONNECT_SAFELY_MCP_API_KEY`; existing REST key preserved. The new alias was not yet injected into the sandbox runtime during verification, so live MCP discovery remains unverified. Unrecognized tool names are excluded. |

There are six new catalog entries; LocalTry and FUSE's OAuth MCP entry already existed. Adding entries or reading metadata does not mark a saved connection Connected. Administrators explicitly add/check each connection through the existing Admin interface.

## Mission capability behavior

The Mission Tool Map includes connected MCP tools and reviewed catalog API operations. API admission verifies the catalog endpoint, registered operation, schema digest, effect and probe classification. Arbitrary HTTP operations cannot acquire command authority by claiming to be reviewed API tools. Account probes and provider-dashboard-only output stay out of collection selection.

The Conductor can consider these capabilities for a mission while source/agent contracts remain binding. Command agents have the same reviewed API capability access as MCP capability access. Catalog agent alignments remain reference/default information; selection does not create permanent grants. Acceptance remains an explicit owner action, followed by narrow saved mission grants, complete learning, argument preparation, and required exact-task approval. Task dispatch checks the accepted mission grant, current connection/schema, specialist revocation and provider access denial. The existing containment rule still blocks ordinary missions from prohibited external records, automation and outbound actions, even when a tool is registered or a task has approval.

The provider request authorizes the corresponding command-rule wording, shared store/Conductor callers, regression assertions, CI addition and fingerprints. The scoped ledgers document this extension. No optimizer formula, source boundary, score, intake execution path or mission deadline changed. The pre-existing owner-governance notice in `teable.md`, missing again from managed baseline `6ff1eb3`, was restored from `3a90d4a`.

## Credentials and request validation

- FUSE Basic credentials are generated on the server from the verified app grant. Both raw and encoded forms are supplied to result redaction.
- Bright Data and Connect Safely require query credentials. Saved endpoints, SDK URLs, tool parameters and connection projections remain credential-free. Only the final checked network request receives the key on its exact reviewed host/path; Bright Data groups are fixed there. Redirects, caller query tokens, alternate hosts/paths, browser-action tools and tool-expansion assistants are refused.
- Existing grants remain the authority; absent/revoked grants fail closed. Connect Safely API and MCP credentials never substitute for each other.
- Static API contracts are bounded snapshots of the vendor OpenAPI documents, not arbitrary proxy operations. Unknown request keys are refused. FUSE search requires exactly one filter source; enrichment is bounded to at most 100 rows/contact IDs; primary contact updates require an actual field; record IDs cannot traverse paths.
- Connect Safely follows its current OpenAPI contract. The older pasted filter guide's `openToWork` is replaced by `openToVolunteer`. The provider says `companyType`, `followedCompanies` and group `memberCount` are ignored, so these are excluded rather than silently treated as restrictions. Sales Navigator URL delegation is outside this bounded integration. All declared nested search fields retain their current types and enumerations.
- Rate-limit and explicit provider failures produce errors without automatic retry. Asynchronous research IDs/statuses are not evidence of completed research. Returned material still goes through ordinary source validation and independent QA.

## Verification

- **313 unique automated tests passed** across 32 test files: API contracts and mapping, secret grants and redaction, MCP protocol handling, direct transport, provider setup, plan acceptance/revisions, mission execution, revocation, learning, dashboard, session workspace, submission recovery, native intake and all governance locks. Eleven new provider tests cover the integration; they were rerun after test-only TypeScript corrections and all passed.
- All 34 API schemas compile under the bounded runtime validator.
- Controlled end-to-end mission test: API proposal waits for explicit owner acceptance with zero provider calls/grants, then collects through its mission-specific grant. Provider-access revocation remains blocking. These tests use in-memory journals and controlled adapters, not live missions.
- Transient live checks used the actual credential vault, direct transport and adapters for the five verified integrations listed above. Only account identity/list reads and MCP initialization/discovery ran. No external search, scraping, research start, enrichment, contact update, campaign, message or live collection ran.
- Changed production code passes ESLint; patch passes `git diff --check`.
- Full TypeScript still reports **23 pre-existing diagnostics**. Final output is byte-identical to the earlier verified baseline diagnostics; no new diagnostic remains.
- Preview `/login` returned HTTP 200. No customer UI was changed; browser interaction suites were not rerun for this integration.

The initial provider/preservation pass identified test fixtures assuming every key travels in an Authorization header, an unprovisioned fixture learning agent, provider-access revocation at a changed caller, and the regenerated governance notice. Those were resolved before the final passing run. Source/schema/effect/credential checks and existing protection assertions were retained.

## Sources

- FUSE: https://docs.fuseai.com/openapi.json and https://docs.fuseai.com/authentication.md. Download SHA-256: `3aea829f5479bc18bf42a2b7556404b2dcec5430b2c61fce2bcffd5a71532064`.
- Connect Safely: https://api.connectsafely.ai/linkedin/openapi.json and supplied endpoint/filter examples. Download SHA-256: `25edd5899ab5e0a29dc41b4a6de89982e07821e1b8a4e092b9f35f04ed10a590`.
- Bright Data: https://github.com/brightdata/brightdata-mcp and its live tools/list response.
- Tavily: https://github.com/tavily-ai/tavily-mcp and its live tools/list response.
- Value Add VC: https://valueaddvc.com/mcp and its live tools/list response.
- LocalTry: https://github.com/philly88r/localtry-mcp.

Live access checks do not prove that every paid operation or account scope works. No saved connection state was changed by them. Publication and managed GitHub delivery were not performed or verified in this request; the previously reported managed-link issue remains separate.
