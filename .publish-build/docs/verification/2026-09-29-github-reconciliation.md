# GitHub reconciliation — September 29, 2026

## Source and scope

The owner requested synchronizing TraceGrid with GitHub, reviewing differences and integrating compatible work while preserving recent dashboard, intake and mission execution changes. The supplied replacement GitHub credential was saved to the existing `GITHUB_DEVELOPMENT_API_KEY` grant. A read-only API check confirmed access to `qlconsulting/tracegrid_app` (repository ID `1384370593`) and reported push/admin permissions. No credential value is included in source or this report.

The sandbox's previously injected environment still held the former credential during the initial check. Direct verification with the saved replacement succeeded. The earlier comparison of `QL-Consulting/TraceGrid-App` concerns a separate repository and is excluded from this reconciliation.

Pinned comparison:

- GitHub `main`: `0f30000a07599aaac1e42b04ce07bc05c0fd8e91`, September 29, merge of PR 82.
- Current workspace baseline: `ecc84272e8ad20e513e094ee0b5fb0a15f44f4c5`.
- Preserved mission implementation: `14d2cff86252f5d7e96ef549dd26340afc542975`.
- GitHub had 948 files; the workspace had 920. There were 686 identical files, 134 changed files, 128 GitHub-only files and 100 workspace-only files.
- No open pull requests or `teable-sync` branch were present at the initial check. GitHub's Governance locks check passed for the pinned remote head; this does not validate the local reconciliation.

Differing text blobs were downloaded into a review directory outside the app and verified against their Git object hashes. The platform-owned credential helper was excluded. Binary reference PDFs, packed model assets and large evaluation/catalog data were not downloaded or executed. A ZIP of the full tracked `14d2cff` source was saved separately as a recovery artifact.

## Integrated compatible changes

| GitHub change | Reconciled behavior |
| --- | --- |
| Native Google Fact Check claim search | Added as an explicitly installed API provider, with one reviewed GET operation, bounded search parameters and server-only `X-Goog-Api-Key`. The existing `GOOGLE_FACT_CHECK_API_KEY` grant is supported alongside the upstream canonical alias. A granted canonical alias retains precedence; unavailable keys do not silently switch accounts. |
| Fixed native API tool identifier and provider query-name mapping | Added optional support without changing existing API identities or Brave array parameters. Fact Check's `reviewPublisher` maps to Google's `reviewPublisherSiteFilter`. Both the adapter and transport validate the same contract. |
| Pipeworx FBI Crime Data Explorer | Added as a separate optional public MCP integration with its six-tool allowlist. The existing OlyPort FBI provider, endpoint, connections and grants remain intact. Discovery does not classify unknown effects as approved reads. |
| MCP provider output-schema error handling | A received result that breaks the provider's declared schema is recorded as a definite provider failure, with no evidence and no repeated tool call. Transport uncertainty retains the existing handling. |

The current research providers, Brave, arXiv pacing, Springer credential handling, credential aliases, exact-URL safeguards and XML parsing are retained. Administrator-only connection setup and current planner eligibility checks apply to the new providers. No live provider connection, capability check, mission task, table migration or external collection was run during this work.

The Fact Check API is offered through the existing connected-provider planning catalog. This reconciliation does not claim the upstream GRIDLOCK-specific static native map, category binding or offline holdings integration.

## Changes kept out of the current app

| Difference | Decision and reason |
| --- | --- |
| Older dashboard, intake screens, authentication callbacks and plan discussion | Preserve current files. GitHub lacks the current session-only dashboard, native intake recovery and owner-directed requirement revisions. |
| GRIDLOCK routed autonomy in PR 82 | Do not import the bypass of exact-task approval. It conflicts with retaining current mission execution approval checks. |
| GRIDLOCK planner, compulsory coverage, command-role changes, semantic model and Python router | Keep the current Conductor, specialist assignment, tool eligibility and execution workflow. These upstream changes form a separate routing implementation and are not transplanted piecemeal into the preserved workflow. |
| Axiom Forge optimizer v4 and its replacement locks | Preserve the currently approved v2 formula, runtime fingerprint and proof files. A synchronization request is not treated as permission to replace governed optimization behavior. |
| WEG and doctrinal holdings, local model packs and migrations | Leave in GitHub pending a separate integration of their routing/agent dependencies. Do not claim that files or repository fixtures create live tables or verified mission evidence. |
| Older provider catalog and transport versions | Integrate additions by targeted edits. Do not replace existing research integrations, source validation or account selection. |
| Platform helper, generated schema context and configuration | Preserve current platform files and current schema metadata. No blind overwrite from the remote snapshot. |

This is a selective reconciliation, not a blanket merge of GitHub `main`. Deferred source remains in GitHub; it has not been deleted from that repository. A future conflict resolution must use this report and preserve the current app, rather than choosing either side wholesale.

## Preservation and governance checks

All application routes, UI components, dashboard, intake, Conductor, chat, source-retrieval and execution-governance source remain byte-identical to `14d2cff`. The runtime engine, durable store and learning implementation also remain identical. The only runtime edits are the reviewed provider additions, API query mapping, optional fixed tool identifier and provider error classification.

Two stale governance checksums were reproduced against both `14d2cff` and the initial workspace baseline: the shared CI hash and the native-intake fingerprint still described code before the approved owner plan-review repair. Their ledgers now record the consistency repair and preserve the existing approval scope. The current CI also checks dashboard/session isolation and both existing and new provider integrations. The generated `teable.md` governance notice was restored byte-for-byte from `14d2cff`.

## Verification

- 87 provider, credential, protocol and research tests passed.
- 188 mission-behavior and governance tests were exercised. The initial run passed 186 and exposed the two baseline fingerprint mismatches; all 10 tests in the two affected suites passed after the documented checksum repair. This yields **275 unique passing tests** across the two non-overlapping groups.
- Tests cover explicit provider installation, checked-connection planner admission, agent eligibility, rejected credential/query injection, header-only keys, grant revocation, sanitization through durable mission records, MCP output-schema failures, current-session dashboard isolation, fresh sign-in, native intake, owner plan revisions, cancellation and execution approvals.
- ESLint passed for all changed production TypeScript files; `git diff --check` passed.
- TypeScript still reports the same 23 pre-existing diagnostics as the prior repair's saved final check. No new diagnostics appeared. A clean full-project type check is not claimed.
- Provider tests use controlled responses. No live Google/Pipeworx result or deployed behavior is claimed. No UI code changed and browser scenarios were not rerun for this reconciliation.

## Delivery boundary

The project reports an error on its managed GitHub link. That link owns transfers between this app and `qlconsulting/tracegrid_app`; the development API key does not replace the link's GitHub authorization. Supported CLI/API searches did not expose a sync retry or repair operation. No clone, remote, push, GitHub branch update or pull-request merge is performed from this workspace.

The reviewed local version is committed for managed delivery. At **2026-09-29 18:53 UTC**, a post-commit GitHub check still returned `main` at `0f30000a07599aaac1e42b04ce07bc05c0fd8e91`, with no `teable-sync` branch. GitHub still lacked `app/api/dashboard/route.ts`, `lib/tracegrid/conductor/plan-requirements.ts` and this reconciliation report. The checked provider/dashboard blobs also differed from the saved app version. **Delivery is not complete.** The managed app reported `idle`, editable version 144; that is not proof of GitHub synchronization or a new publication.

The remaining action is to repair the existing app link in the platform's GitHub sync panel. The supplied key's verified write permissions do not repair that separate managed connection. If the platform subsequently creates a conflict branch, the owner resolves it on GitHub at https://github.com/qlconsulting/tracegrid_app/compare/main...teable-sync, preserving the reviewed app behavior described above. No publication is performed for this request.
