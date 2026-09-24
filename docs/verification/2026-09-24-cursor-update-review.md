# Cursor update review — 2026-09-24, 22:59 UTC

## Repository state

Reviewed `qlconsulting/tracegrid_app` through the granted GitHub connection. GitHub main resolves to `fa63f88c2c898e7463ae3245b1d792622b56b0b2`, including the direct app-key MCP routing completed earlier. This corrects the earlier statement that the commit was only local: platform synchronization has since placed it on GitHub.

The local checkout contains that commit plus `1962e5a` (platform baseline sync), whose changes are a schema metadata file and `teable.md`. No Cursor draft changes were merged or applied during this review.

Five Cursor draft PRs were created after the previously reviewed Cursor commit `3c5f81f`. All remain open and unmerged:

| PR | Head reviewed | Change | Assessment against current main |
| --- | --- | --- | --- |
| [23 — Tough Tongue](https://github.com/qlconsulting/tracegrid_app/pull/23) | `99a076e3add5ade5ade1e4f8fd5b7f94a9be0c04` | Adds the documented 27-tool allowlist and read/write classifications; excludes `rest_proxy`. | Connection already exists and uses its app-granted PAT directly. Reconcile the tool policy with the current live catalog, preserving that authentication path. The draft uses manually configured tokens and `credentialKey: null`. |
| [24 — AnyToSpeech](https://github.com/qlconsulting/tracegrid_app/pull/24) | `38a58d7f1150f2e3876e5125a80dd9af25134eb5` | Sends ANY_TO_SPEECH_API_KEY inside a signed Netlify envelope. | Superseded for runtime routing by the direct app-key connection already on main. No worker deployment is needed for the current direct path. |
| [25 — Flow](https://github.com/qlconsulting/tracegrid_app/pull/25) | `3867ca7c41cdd68a7d639432f5113aa9fc6a2112` | Adds a 33-tool allowlist, 17 read classifications and write classifications for messages/account changes. | Useful policy additions; retain CHOOSE_FLOW_API_KEY and the existing connection identity. The draft's `credentialKey: null`/manual-token setup conflicts with current direct-grant resolution, which requires a catalog credential key. |
| [26 — ViralSky](https://github.com/qlconsulting/tracegrid_app/pull/26) | `a6cd4f52c60baaa1d007489a8888c97750471dbf` | Adds five-tool catalog policy, free credit read and approval-gated generation; excludes publishing. | New catalog coverage. A saved ViralSky connection exists, but main has no provider-specific catalog/tool policy yet. No matching app secret was present in the latest binding review. |
| [27 — URL intake](https://github.com/qlconsulting/tracegrid_app/pull/27) | `35c35fbac874ec1f4df8281ecb81da9b2413782e` | Direct public-page reads, then rtrvr → CustomJS → Search1 → Notte; broader reviewed source-reader eligibility. | Addresses the existing direct-extraction gap, but contains the reproducible findings below. Hold for correction. |

These drafts overlap the provider catalog, UI labels, documentation and test counts changed on main. Reconcile their specific additions instead of replacing those files with older branch versions. In particular, retain `DIRECT_PROVIDER_SECRETS`, direct transport, separate Paperguide MCP OAuth, and unchanged worker routing for providers without app bindings.

## Findings in PR 27

### P1: Missing source URL provenance is replaced with the expected URL

[readers.ts at the reviewed head](https://github.com/qlconsulting/tracegrid_app/blob/35c35fbac874ec1f4df8281ecb81da9b2413782e/lib/tracegrid/source-retrieval/readers.ts#L92): when a single MCP text item is not JSON, `rawPage` manufactures `finalUrl: expectedFinal` and `url: requested`. Raw HTML with a valid title then passes `parseBrowserPage` even though the provider never returned a final URL. The later comparison checks those locally supplied values, so it cannot detect different-page output or provider-side redirects.

Controlled reproduction against the downloaded exact source returned an accepted source attributed to `https://example.com/requested-article` from HTML containing no URL metadata. No network requests were made. Require actual provider-returned provenance or keep the content explicitly unverified; do not manufacture a confirmed destination.

### P2: HEAD-unsupported sites are rejected before their readable GET response

[url.ts at the reviewed head](https://github.com/qlconsulting/tracegrid_app/blob/35c35fbac874ec1f4df8281ecb81da9b2413782e/lib/tracegrid/source-retrieval/url.ts#L53): `fetchPublicPage` throws `destination_blocked` whenever the initial HEAD response is not 200 or one of the selected fallback statuses. A HEAD 405 therefore prevents GET and also escapes the handler's `UnreadablePage` fallback. This excludes public sites that support GET but intentionally reject HEAD.

Controlled reproduction provided HEAD 405 and a readable GET 200 through the function's injected transport. The result was `destination_blocked`, with zero GET calls. A bounded GET should be allowed to establish readability while preserving public-DNS and redirect checks.

The draft additionally changes unknown-effect source-reader authorization and provider ordering. Those behavioral changes deserve dedicated integration/approval tests when reconciling the draft; the two findings above alone are sufficient to hold it.

## Verification limits

- Read all changed-file patches for PRs 23–27. Read the full exact-head readers and URL modules for PR 27.
- Reproduced both reported defects offline against those modules with injected transports/resolvers. No live source retrieval or provider operation ran.
- GitHub check runs and classic commit statuses are empty for all five reviewed head SHAs. Empty results are not test failures, but provide no CI pass evidence.
- PR descriptions report local tests: #23 35, #24 34, #25 35, #26 39, and #27 15 retrieval plus 16 intake/prefill. Those suites were not independently rerun on the draft branches in this review.
- This is a focused update/reconciliation review, not an exhaustive audit of all open historical PRs.
- No GitHub comments, reviews, merges, pushes, deployments or application-code changes were made. Only this local review record is committed.
