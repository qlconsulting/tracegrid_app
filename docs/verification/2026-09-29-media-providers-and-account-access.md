# TubeOnAI, Press Ranger and administrator-only provider account tools

Date: September 29, 2026. Reviewed baseline: `f3f5ee7`.

## Owner request and delivered scope

Add `https://app.tubeonai.com/mcp` and `https://pressranger.com/mcp` for relevant TraceGrid media summarization/review. Across MCP providers, reserve account, credits, usage, billing and similar tools for administrators. This request does not authorize publication, automatic installation, searches, summary jobs or outreach.

TubeOnAI is a new optional catalog entry. Press Ranger already existed; its catalog and credential assumptions were corrected against its actual discovery response. Both remain explicit administrator connection choices. Listing or refreshing the catalog and granting a credential do not save, enable, connect or dispatch a provider.

## Reviewed capabilities

| Provider | Mission capabilities | Excluded operations |
| --- | --- | --- |
| TubeOnAI | `summarize` with only `create` and `status`; `query_content` for summaries, transcripts and existing repurposed content; bounded media-library `search` | Summary delete, retry/force, repurpose generation, saved prompts, channel subscriptions, automatic summaries, collection management, webhooks and unknown arguments |
| Press Ranger | `search-journalists` for profiles or published coverage, and `search-podcasts` | Company/release creation or changes, publication/distribution, contact-list writes and unrelated account operations |

TubeOnAI's `manage_credits` is retained for explicit administrator diagnostics, with bounded balance/usage/history actions. It cannot be selected or called by user missions or agent workers. Other providers' account tools receive the same principal restriction, including custom MCP connections and legacy tools without a saved classification.

Live schemas are intersected with local reviewed contracts. TubeOnAI content reads are capped at 50 records; transcript reads require an ID. Status uses a valid summary UUID. Public summary URLs pass the existing public-address checks before dispatch. Press Ranger searches require a meaningful search/filter and are capped at the documented 25 results, with bounded strings, arrays and numeric filters. Unknown arguments cannot supply callback, account-change or outbound routes. Changes to the remote schema change the effective digest and invalidate the previous executable contract.

Creating a TubeOnAI summary requires exact-task approval. Its status action is a bounded read, despite sharing the provider's `summarize` tool with creation. Press Ranger searches retain exact-task approval because returned contacts use export credits. Relabeling these tools read-only cannot bypass that approval; their reviewed effects remain fixed through administrator review and rediscovery.

Summary creation acknowledgements, IDs, incomplete/failed jobs and completed statuses without content do not become collected media evidence. Completed content still enters ordinary validation. Summaries are derived interpretation; the original source/transcript remains necessary for quotations and factual verification. Library search is retrieval over previously saved material, not a claim that new media was collected.

## Credentials and live checks

| Provider | Selected credential | Verified result |
| --- | --- | --- |
| TubeOnAI MCP | `TUBE_ON_API_KEY`, Bearer MCP access token | Production vault, direct transport, MCP initialization and discovery succeeded; three mission tools and one administrator-only credit tool were available. |
| Press Ranger MCP | `PRESS_RANGER_API_KEY`, verified Bearer MCP access credential | Production vault, direct transport, MCP initialization and discovery succeeded; two reviewed research tools were available. |

`TUBE_ON_DEVELOPER_API_KEY` is a separate REST developer credential and is not substituted. Press Ranger's older catalog statement that its granted key could not authenticate MCP was disproved by the live handshake and corrected. A connection's explicitly saved encrypted access token takes precedence over an app-secret mapping, preserving the administrator's selected account.

The final transient checks used the actual `TeableCredentialVault`, adapters and direct provider transport. An additional transport guard rejected any `tools/call`. Both providers reported **zero tool calls and zero saved connections**. Credentials were not written into source, fixtures or reports. Public discovery snapshots are saved under `tests/fixtures/` for reproducible contract tests.

Live checks establish authentication and discovery only. They do not establish paid search entitlement, summary-job success, media coverage or result quality. TubeOnAI documents reliability limits for Spotify/Apple Podcasts episode links. Press Ranger documents a paid-plan requirement and metered contact reveals. No paid endpoint was exercised.

## Account authorization and customer privacy

- Discovery classifies account operations from tool identity/title, description and enumerated routing choices. The rule applies across catalog and custom MCP providers; read-only annotations do not confer permission.
- Legacy tool names and schemas are checked independently of the saved flag. Fresh discovery is checked again before `tools/call`, so an old matching schema/grant cannot conceal a newly identified account operation.
- Mission maps, planning eligibility, command/specialist assignment and just-in-time grants exclude account tools. Existing grants, harmless-test flags and exact-task approvals cannot override the principal restriction.
- Runtime authorization requires a verified administrator identity for account access and repeats the check at dispatch. Workers executing user missions remain workers even when a mission owner is an administrator.
- Explicit administrator diagnostics remain available. Their results are marked administrator-only, do not become mission evidence and are filtered from customer activity/results. Invocation markers preserve privacy if tool metadata later changes.
- The shared registered-API account/probe path applies the same boundary. Source research that merely mentions its credit cost remains eligible; public corporate credit research is not treated as provider account administration.

Admin connection details identify restricted tools. Read-only and harmless-test controls cannot clear the restriction. Provider connection management and catalogs remain administrator-only.

## Verification

**378 unique automated tests passed across 40 test files; zero failures.** The final run includes:

- 15 media/account-boundary tests using captured live schemas and actual MCP protocol servers under controlled local transport;
- provider authentication, direct transport, schema drift, argument validation, revocation, uncertainty/no-retry and privacy regressions;
- runtime, OAuth, account isolation, client controls, mission maps/access, learning and Conductor tests;
- current-session dashboard, fresh-workspace/session behavior, owner plan revisions and submission recovery;
- native intake, contextual cues, qualified launch and every governance lock.

The new tests cover real adapter discovery/calls in isolation, blocked deletion/force/callbacks, exact-task approval after attempted read-only relabeling, status calls, no evidence from pending jobs, changed descriptions with unchanged schemas, verified admin diagnostics, customer/worker denial despite existing grants, preserved explicit tokens, bounded Press Ranger searches, and explicit/idempotent installation. Controlled calls are test-only; they are not live provider collection.

An older tool-access assertion still expected the approved `f3f5ee7` API-capability extension to exclude command agents from `rtrvr-api`. The assertion was corrected to match that existing behavior; `lib/tracegrid/tool-access.ts` was unchanged. The optimizer ledger's initial quoted approval was retained in its original position; the new request is explicitly labeled a paraphrase. No approval quotation was invented.

Changed production files pass ESLint and `git diff --check`. Final TypeScript diagnostics match the prior **23-diagnostic baseline byte-for-byte**; no new diagnostics remain. Preview `/login` returns HTTP 200. The small Admin labeling change was linted and type-checked; no new full browser workflow run is claimed.

Temporary logs: `/tmp/tracegrid-media-final-tests.log`, `/tmp/tracegrid-media-types-verified.log`, `/tmp/tracegrid-media-lint-final.log`, `/tmp/tracegrid-media-live-verified.log`. These may disappear after a sandbox restart; this report and the test fixtures are durable.

## Governance and delivery

The user's current account restriction explicitly narrows command-tool authority. Its rule wording, callers, regression checks, shared CI and fingerprints are recorded in the command and ingestion ledgers. Optimizer source/formula/proofs and the containment implementation remain unchanged. Intake still uses native services; no MCP execution was added to intake.

Final governed fingerprints:

- Command authority: `51d6ba5f1654635945486992ee8853a42c9bd16f17b21c28c6e4f3ea9dc836e0`
- CI workflow: `31c2b41c6de7fd81eea0f0bf8dd68ce2dc0017b291360624a15312c69fb23ae1`
- Optimizer ledger document: `240e3d5405c0ec5801ae5ab870c2b8fe407799b2765c3636d60b16845d33cf56`
- Ingestion wiring/ledger: `b221e69565627453687224b5d205e4293f20415a9f00d900cd56b253bf1912cf`

Changes are saved for Preview, not published. No database migration, permanent provider setup, live mission, outbound message or repository push was performed. Managed GitHub synchronization remains a separate unresolved delivery issue; this verification does not establish remote delivery.
