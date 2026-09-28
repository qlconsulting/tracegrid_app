# Cursor merged-source delivery check — September 28, 2026, 19:43 UTC

The owner requested: “Pull all github updates from Cursor.” The latest Cursor conversation is now readable and reports completed merges. The managed app source still does not contain that work.

## Source actually delivered

- Workspace baseline: `61d8f6a`, clean before review.
- Published app status: **success, version 130**, corresponding to reviewed release source `1b2dccc`.
- A fresh `teable app get-code` export returned **841 files**. Every exported file matches `1b2dccc` byte-for-byte. `.gitignore` is the only tracked file not included in the export and was retained.
- Against the workspace baseline, only the two OAuth callback files and `teable.md` differed. The generated baseline had reverted their already-approved safeguards. They were restored to the saved app export and published source exactly.
- No new GRIDLOCK, semantic embedding, native fact-checking or reference-holdings source was delivered. Confirmed absent: `docs/routing/doctrinal-gateway.md`, `lib/tracegrid/native-fact-check.ts`, `data/reference/weg_baseline.json`, and `data/reference/doctrinal-references/`.
- The available optimizer still declares `axiom-forge-optimize/2`. No formula, lock hash, runtime fingerprint or approval ledger was changed by this review.

## Cursor's latest reports

The existing Cursor connection lists one matching TraceGrid agent, `bc-fe0b7ff2-27e0-4b7c-966c-612f8ce70bd0`, now **FINISHED**. Its current metadata points to `cursor/fix-empty-journal-head-0bd0` and PR 1; those fields are not treated as proof of the latest remote branch or merge. Reported file-change counters also do not prove delivery.

The conversation contains **1,853 messages**. The 128 messages after the previously reviewed 1,725 were inspected through a credential-filtered local result. No credential values were included in this report.

Cursor reports:

| Work | Claimed merge |
| --- | --- |
| GRIDLOCK routing, local ONNX semantic model and prerequisite changes | PR 78, `1dcd7f9`; reported earlier in the new conversation segment |
| Native Google Fact Check and its Mission Tool Map row | PR 79, `de747c9` |
| CIA WEG baseline and Doctrinal References holdings/mapping | PR 80, `9bafc57` |
| Axiom Forge optimize formula v4 and A/B stress test | PR 68, `aca358d` |

The final message says all three remaining open PRs were merged and pushed to `origin/main`, with none left open. It also says a profiler dump and a failing doctrine-gauge test remained uncommitted. These are **Cursor's reports**, not independently verified GitHub merge, head or CI results.

Earlier messages describe a Pipeworx FBI provider, distinct from TraceGrid's already connected OlyPort FBI Crime Data provider. They also say the Doctrinal References PDFs/holdings were committed in the repository but the live database table was not created in that environment. This review does not equate repository holdings with a live Teable table or replace the existing OlyPort integration.

## Delivery blocker

The current project context reports the app's managed GitHub link as **error**. The exposed app APIs provide the saved app export and deployment status, but searches for app GitHub synchronization and broader GitHub controls expose no supported pull, retry or link-repair action. A source export reads saved app code; it is not evidence that remote `main` has been fetched successfully.

The required source route remains the existing link to `qlconsulting/tracegrid_app`, branch `main`. No alternate GitHub connection, clone, remote push, merge, branch replacement or message to Cursor was used. No specific conflict or cause is inferred from the generic sync-error state.

The owner needs to resolve the error shown in the app's GitHub sync panel so the linked source can arrive. Once delivered, the actual source can be reconciled with current intake, credential and FBI integration work and reviewed under the seven governance locks. Until then, these newer Cursor changes remain pending integration.

## Safeguards retained and checked

Restoration retains explicit directory-denial handling, Google account completion checks, fresh sign-in at `/` without historical `from` restoration, native code exchange and popup relay, and the approved governance/Users-role guidance. All restored files are byte-identical to the published version 130 source.

- **66 tests passed across 11 files**, covering all seven governance locks, OAuth policy and callbacks, listed-account access and session isolation.
- Both restored TypeScript callback files passed ESLint.
- `git diff --check` passed.
- No new feature code was integrated, no mission or provider data tool was run, and no credential or database configuration was changed.
- No publication occurred. The verified public release remains version 130.

## Follow-up publication instruction — 19:50 UTC

The owner requested publication **after making the implementations**. This authorizes publishing the integrated update once its source is delivered and verified; it does not establish that the missing implementation is present.

A new managed export at `2026-09-28T19:51:41.349110Z` contained **842 files**, all identical to workspace `0a54460`, with no new or changed files. The additional file is this prior delivery review. The app reports editable version 131 with status `idle`; that is not a newer successful publication. Version 130 remains the last confirmed public release.

The app CLI exposes no repository pull or repair command. The app-list response provides only ID, name, description, publication flag and preview URL; it does not expose the detailed GitHub sync error. The exact message displayed in the app's GitHub sync panel is needed to diagnose the next repair step without guessing a conflict, permission issue or size limit.

No application code changed and no tests were repeated for this documentation-only follow-up. Integration and the subsequently authorized publication remain pending on managed source delivery.
