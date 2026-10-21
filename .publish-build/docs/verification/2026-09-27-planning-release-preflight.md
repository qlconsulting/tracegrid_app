# Publication preflight after checking Cursor — 2026-09-27

## Source selected for publication

The user requested publication after checking GitHub updates from Cursor. The managed app export contained **808 files**, all matching the tested application source at **`556ba8adadff2f6378ed31f90c2d31b68316a20c`**. The local `.gitignore` and platform-injected preview files are excluded from this comparison. No incoming application changes or missing source files were found.

Managed metadata at `2026-09-27T21:10:56.434Z` reported saved version **112**, that same commit, and `unpublishedChangesReason: code`. The publication CLI reported version 112 awaiting deployment. This establishes the available application contents; it does not establish the GitHub `main` head or any PR's merge status.

The selected source includes the longer-source intake repair and the Planning Agent preparation recovery. The new publication commit adds only this verification note.

## Cursor and GitHub update check

Cursor agent `bc-fe0b7ff2-27e0-4b7c-966c-612f8ce70bd0` was **RUNNING**. Its metadata still identifies `cursor/axiom-optimize-ab-stress-0bd0` and [PR #68](https://github.com/qlconsulting/tracegrid_app/pull/68). Its conversation had **1,313 messages**, compared with 1,210 at the earlier source check. A second read at `2026-09-27T21:14:33.003Z` confirmed the same message count.

Recent Cursor messages report:

- Earlier optimizer work in PR #68 and the blank-slate routing registry in [PR #69](https://github.com/qlconsulting/tracegrid_app/pull/69).
- Pushed changes introducing a per-run 15-tool limit and split operations.
- Pushed changes removing the external worker/Netlify provider path and using directly granted TraceGrid secrets.
- Ongoing routing-lexicon tooling and public research for unconnected MCP servers.

These are Cursor reports, not independently verified GitHub commits or merges. The corresponding implementations are **absent from the current managed source** and are **not included in this publication**. The active Cursor run's unfinished work is not a release candidate.

Cursor specifically reports that its provider-path removal depends on additional directly granted provider keys before merging. No credentials were moved, rotated, revoked, copied into chat, or bound as part of this publication. The current tested provider path remains in the selected source.

The app's existing managed GitHub link is the supported source-transfer path. The available API search exposed no repository-head, PR-merge, or sync-trigger endpoint. This investigation did not use a separate GitHub credential, clone, direct push, remote replacement, or merge. It did not establish a managed-sync conflict. Current remote head/merge verification and delivery of the newer PR source remain outstanding.

Cursor conversation handling omitted credential-bearing messages and redacted token-like strings. Only read operations were made against the existing connected account.

## Validation

The application source is unchanged from the immediately preceding verified repair:

- **426 tests across 47 files passed**, including intake, planning, human acceptance, runtime/learning enforcement, cancellation, session isolation and authentication recovery.
- Two actual-component Chromium scenarios passed for preparation recovery and an uncertain run's no-retry controls.
- Real isolated Planning Agent generation returned all three definition artifacts in **29,985 ms**, with no production mission/learning writes or collection calls.
- Scoped lint and whitespace checks passed. The existing 28 TypeScript diagnostics remain; no clean full-project typecheck is claimed.
- A fresh publication check ran all four governance lock suites: **15 tests passed**. No governed file, hash, fingerprint or approval ledger changed.

See [planning recovery verification](2026-09-27-planning-preparation-recovery.md) and [long-source ingestion verification](2026-09-27-recurring-ingestion.md) for the implementation evidence and limitations.

## Deployment procedure

Publish this saved source through the managed app, wait for terminal success, then check both the custom and platform domains. The live checks verify login rendering, the production absence of developer bypass, the single CloudFilt script, and no-store JSON authentication errors for mission, intake and workspace APIs. They do not execute an authenticated mission or verify the owner's Google completion.

The managed deployment status and the publication response are authoritative for the final deployed version. A successful deployment does not prove the newer Cursor branches were merged or synchronized.
