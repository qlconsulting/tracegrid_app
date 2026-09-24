# App-bound MCP routing — 2026-09-24

## Scope and routing

Matched the current app's credential grant metadata with the provider catalog and saved runtime registry. No secret values were displayed. All known MCP providers matching app-granted keys now dispatch directly:

| MCP provider | App alias | Header |
| --- | --- | --- |
| Creator Insights | CREATOR_INSIGHTS_API_KEY | Authorization: Bearer |
| CustomJS | CUSTOM_JS_API_KEY | x-api-key |
| Search1API | SEARCH_ONE_API_KEY | Authorization: Bearer |
| NarrateAI | NARRATE_AI_API_KEY | x-api-key |
| AnyToSpeech | ANY_TO_SPEECH_API_KEY | Authorization: Bearer |
| Flow | CHOOSE_FLOW_API_KEY | Authorization: Bearer |
| Tough Tongue | TOUGH_TOUNGE_API_KEY | Authorization: Bearer PAT |

The already-direct Paperguide REST and CustomJS APIs stay direct. Paperguide's REST key does not authorize its MCP server.

MiroMiro, rtrvr, Notte, Rival Ads, and Tracetify have no matching app bindings and retain worker routing. Unrelated REST worker paths are unchanged. Existing Paperguide/LocalTry/Fuse/Press Ranger/ViralSky OAuth configuration is preserved.

The direct mapping is explicit and shared by runtime authentication and Admin labels. It reflects bindings verified for this request, not arbitrary environment-name or endpoint inference. Revoking a mapped app grant fails closed; it does not switch credentials to a Netlify account or replay the request.

## Newly recognized providers

The saved registry contained Flow at https://api.chooseflow.ai/mcp with an OAuth placeholder. Its unauthenticated initialize response explicitly documents Bearer API-key authentication. Runtime now resolves the reviewed app grant without changing the saved connection ID, revision, credential record, or permissions. Catalog authentication restrictions remain exact; changing the saved endpoint or credential audience blocks dispatch.

The app also grants TOUGH_TOUNGE_API_KEY. The official documentation at https://github.com/tough-tongue/toughtongue-skills specifies https://api.toughtongueai.com/api/public/mcp and Bearer PAT authentication. Added that catalog entry and installed its connection with no tool grants.

## Live checks

Authenticated checks used the managed Preview server and only initialized MCP sessions and listed tools. No calls, media jobs, searches, messages, LinkedIn actions, meetings, provider mutations, or missions were executed.

| Provider | Check time (UTC) | Result | Discovered / available contracts |
| --- | --- | --- | --- |
| NarrateAI | 2026-09-24T22:44:00.880Z | Connected | 18 / 18 |
| AnyToSpeech | 2026-09-24T22:44:26.481Z | Connected | 28 / 28 |
| Flow | 2026-09-24T22:45:06.940Z | Connected | 33 / 3 |
| Tough Tongue | 2026-09-24T22:45:58.976Z | Connected | 35 / 33 |

Existing connection identities, revisions, grants and invocation records were unchanged across each check. Tough Tongue installation created no grants or invocations. Unavailable discovered contracts remain blocked by existing schema/result-access rules; discovery does not create execution permission.

## Verification

Targeted routing/provider/OAuth tests pass. Tests cover exact aliases and authentication headers, all app-bound direct destinations, unmapped worker providers, separate OAuth providers, saved Flow identity preservation, endpoint/audience rejection, grant verification, missing credentials, no worker-signing requirement, response redaction and approval revocation.

The initial full-suite command reached its 60-second harness timeout. A serialized rerun completed in 69 seconds: **241 passing tests, zero failures**. Changed-file lint is clean. TypeScript reports only the four known platform diagnostics in the Google/Teable callback routes, `lib/auth.ts`, and `lib/credentials.ts`; no changed-file errors remain.

A read-only authenticated browser check confirmed Flow's direct app-secret label and Test Connection control, Notte's retained strats-sight label, and zero client runtime errors. No production build was run. No publishing, worker deployment, GitHub push or key rotation was performed.
