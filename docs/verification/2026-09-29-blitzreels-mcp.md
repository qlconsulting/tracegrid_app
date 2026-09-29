# BlitzReels MCP setup and pending activation

Date: September 29, 2026. Source baseline: `230cc3b`.

## Status

The requested BlitzReels connection was already installed in TraceGrid's saved registry as `provider_blitzreels-mcp`. A read-only inspection of journal revision 1367 found it enabled, with **Not configured** health, no saved OAuth token and zero discovered tools. Its endpoint is the provider's canonical `https://blitzreels.com/api/mcp`. The requested `https://www.blitzreels.com/api/mcp` is also an official working MCP endpoint; both are recognized for tool filtering.

This request completes the reviewed media catalog and authentication checks. The user granted a separate **`BLITZREELS_MCP_ACCESS_TOKEN`** through the secure credential card. The existing **`BLITZREELS_API_KEY`** was preserved. Grant metadata confirms that both remain distinct.

**Live activation is still blocked:** the new OAuth alias was absent from this session's process environment and managed environment files. Its value, validity and authorized workspace have therefore not been verified. No saved connection was falsely marked Connected. Supported CLI/API discovery exposed no sandbox restart or credential-refresh action. After the platform loads the grant, the next explicit Admin connection test can authenticate and save the reviewed tools. Do not request a duplicate grant to solve an environment refresh problem.

## Verified authentication facts

Official sources:

- `https://blitzreels.com/auth.md`
- `https://blitzreels.com/mcp.md`
- `https://blitzreels.com/.well-known/oauth-protected-resource/api/mcp`
- `https://blitzreels.com/.well-known/oauth-authorization-server`
- `https://blitzreels.com/.well-known/mcp/server-card.json`

MCP uses OAuth 2.1. The advertised protected resource is `https://blitzreels.com/api/mcp`; the authorization server is the provider's Supabase OAuth service. Authorization-code and refresh-token grants and PKCE are advertised. Workspace REST keys use a different contract. The already-granted API key has the documented REST-key format; it was not sent to MCP as a substitute.

Actual SDK initialization and `tools/list` returned **122 tools without authentication**. A single unauthenticated `workspaces_list` request with `{limit:1, offset:0}` returned HTTP **401** (`invalid_token`, no authorization provided). This proves public discovery is not evidence of an authorized account connection. No account data was returned.

The earlier GET fetch of the supplied URL advertised a redirect to a private address. That redirect was not followed. MCP POST negotiation succeeded at both official HTTPS hosts without redirects.

The actual public tools/list snapshot SHA-256 was `c0c5a9bb3377e2bf535b9ab3ff4ee9735fb4153046ed29dbf5fb2c1af60f9629`. Relevant schemas and representative excluded operations are saved in `tests/fixtures/blitzreels-mcp-tools.json`.

## Installed capability boundary

The integration admits **23 reviewed media reads**:

- Existing projects and bounded project context.
- Media-library records, bounded transcript segments and image/thumbnail previews.
- Existing clip candidates, presets, clips, processing status and inspection.
- Existing caption themes and words, completed-export caption tracks and signed download links.
- Existing generation-job status, editor snapshots, storyboard review and recording-set inspection.
- Existing provider-reported content engagement; these observations do not establish attributable leads, sales or revenue.

Transcript `summary` mode contains metadata, so actual speech review must request bounded `text` or `full` segments. Pending jobs, status IDs and unrendered projects are not completed video artifacts. Existing signed export URLs can expire and must be refreshed through the existing read operation. Media and generated interpretations still require the normal source and validation checks.

One additional operation, **`workspaces_list`**, is retained exclusively for administrator diagnostics and the bounded connection check. It is excluded from mission selection and cannot be delegated to an ordinary user or worker. Legacy workspace identity/settings tool names receive the same administrator-only classification, including the shared API path.

Generation, clip creation, editing, imports, deletion, public sharing, workflow execution and account-setting changes are excluded from this media-review integration. All admission uses exact reviewed tool names, not provider annotations or keyword guesses. Discovery filters both official host spellings, including manually configured connections without a catalog ID. Existing schema validation, grant checks, fresh discovery, containment and revocations remain in force.

## Runtime and credential changes

- The installed connection uses the separate app-granted OAuth token when no explicitly saved token is selected. An existing encrypted token remains preferred.
- The credential vault normalizes an optional Bearer prefix and rejects known BlitzReels REST-key formats even if mistakenly entered into the MCP-token grant. Redaction covers the normalized bearer value.
- Connection testing first discovers tools, then validates and makes exactly one `workspaces_list` authorization read. Rejected credentials, authentication challenges, tool errors and explicit account errors fail the check. Public discovery alone cannot set Connected.
- The account probe's data is discarded; only the reviewed tool contracts and server metadata leave the check. No mission evidence, collection, generation or publication occurs.
- Credential rechecks use the same effective app-grant mapping as the initial request. This preserves legacy installed OAuth placeholders while still checking revocation immediately before dispatch.
- Admin credential status calls this an OAuth token and continues to identify the old REST key as a separate, non-substitutable credential.

## Verification

**383 unique automated tests passed across 40 test files, with zero failures.** Coverage includes actual controlled MCP negotiation and dispatch, all new BlitzReels branches, provider credential isolation, media and account authorization, existing runtime/provider behavior, current-session dashboards, fresh workspaces, owner plan revisions, submission recovery, native intake and all governance locks.

BlitzReels-specific checks prove:

1. Exactly 23 mission reads plus one administrator-only workspace check are retained; all retained live input contracts compile.
2. Both official hosts receive the same filtering, while unrelated hosts do not inherit the provider policy.
3. A public catalog followed by an OAuth rejection cannot make the saved connection Connected.
4. A transcript request reaches the original MCP tool with the exact approved arguments and a response satisfying its real declared output schema.
5. User/worker account reads, unreviewed generation, sharing, editing and workflow operations never reach tools/call.
6. Account probe results are not returned with discovery metadata.
7. REST keys cannot substitute for the OAuth grant; grant revocation prevents access, and explicitly saved tokens retain precedence.

Production ESLint and whitespace checks pass. Final TypeScript diagnostics match the existing **23-diagnostic baseline byte-for-byte**. Preview `/login` returned HTTP **200**. No browser workflow test or authenticated live BlitzReels media execution is claimed.

Temporary verification artifacts: `/tmp/tracegrid-blitz-verified-tests.log`, `/tmp/tracegrid-blitz-verified-types.log`, `/tmp/tracegrid-blitz-verified-lint.log`, `/tmp/tracegrid-blitz-live-check.ts`, `/tmp/tracegrid-blitz-registry.ts`. These may disappear on restart; this report and fixtures are durable.

## Delivery and next action

The source changes are saved in Preview, unpublished. There was no permanent runtime-journal write, mission creation, paid media call, generation, render, export start, outbound action or data migration. The new credential grant is the only persistent external configuration change in this request.

Remaining activation work: load the already-granted OAuth token into the managed runtime, then run **Admin → BlitzReels MCP → Test connection**. This authenticates the workspace and saves the reviewed tools through the existing verified administrator path. If authorization fails after the token is available, preserve the same connection/grant and diagnose that token; do not fall back to the REST key.

Managed GitHub delivery remains a separate unresolved item. No push or publication was attempted. Optimizer, containment and other governed source files and fingerprints were unchanged; the existing CI media suite automatically includes these new regressions.
