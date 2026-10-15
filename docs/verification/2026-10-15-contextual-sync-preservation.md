# Preservation review — 15 October 2026

The owner authorized review, preservation and synchronization of current TraceGrid work through the managed GitHub link. This review does not publish the app, activate schedules or re-enable GitHub Actions or Netlify listeners.

## Source reconciliation

At `2026-10-15T04:55:17.658Z`, the workspace HEAD was `f86497d30f0d0eeeba396650cf435807822b28fb`. The audited managed-source response contained version 254 and 1,800 files. App metadata identified commit `6545af1e7ab2c6fe75b3d0bca7c2fbd6c296c2bf`; this is managed metadata, not an independent GitHub HEAD read.

The full comparison covered 1,799 tracked paths, excluding platform-owned injected files. Of those paths, 1,775 matched, 21 differed and three were absent from saved source. Four additional managed paths were absent from the workspace.

The reconciliation preserves:

- Incoming output leak protection, its call sites, owner approval ledgers, lock tests, CODEOWNERS and workflow registration, with the reviewed managed bytes unchanged.
- Incoming shared request pacing, empty-body handling, Next.js settings and the existing publication gate. The publication script was inspected and syntax-checked, never executed.
- The incoming Mission Tool Map schema annotation and both sets of integration guidance.
- The newer 26-field follower schema and the dedicated Rival Ads schema, including all field IDs. No table or record writes were made during this code reconciliation.
- The existing archive ignores, both text-encoded original archives, report/export work, Information Domain work, Writing Studio styling, dashboard, globe and source-review changes.

`teable.md` combines the incoming governance and reference guidance with the newer Rival table entry and the [Grid/contextual-intelligence requirements](../architecture/contextual-intelligence.md). The legacy follower schema in the managed snapshot was not allowed to replace the newer 26-field version.

One local-only file, `components/tracegrid/FormattedReportSections.tsx`, was an unused baseline artifact. No application imports referenced it. The managed source omitted it, and the existing owner-approved report-standard test explicitly requires its absence. Its exact bytes were backed up outside the repository before preserving that removal. The approved `ReportDocument` implementation and its hashes remain unchanged.

The pre-reconciliation Git bundle, source hashes, reviewed differences and removed-component backup are stored in the private workspace output directory `contextual-sync-20261015`. No credentials or temporary discovery dumps were added to the repository.

The final pre-commit source read at `2026-10-15T05:18:21.500Z` still returned version 254. After reconciliation, 1,798 of its 1,800 files match the staged workspace exactly. The two intentional differences are the newer follower fields and the combined `teable.md`; every managed file is accounted for. The 23 restored incoming paths match their saved bytes, and all 1,775 initially matching paths remain unchanged. The staged credential scan found zero bound credential values in additions.

## Completed artifacts included

- [The Grid and contextual-intelligence requirements](../architecture/contextual-intelligence.md), including the country/command feed-reader role, evidence requirements and remaining integration work.
- [The inactive upgraded Rival Ads account template](../../automation/templates/rival-ads-upgraded-account/README.md), its exact previously delivered script, flowchart, dated verification record and offline checks.

The template remains disabled by default. The offline disabled-state check now verifies the settings actually present in the file. Its script checksum remains `38e36e2eee37c906911cc3085404b45f9f90689fc3bbdc44308aec22cb380bdc`. No credential grant, provider operation, native workflow run, allocation, schedule activation or TaskMagic change was performed for this reconciliation.

The source expansion and application cutover remain separate unfinished work. The candidate catalogue has not been treated as approved sources or confirmed follows. Legacy fixed-list maintenance still needs isolation before follower expansion.

## Verification

There are **115 distinct passing checks** across the focused suites:

- Governance fingerprints and wiring, including the incoming prompt-hardening guard and report standard.
- Research-archive preservation, integrity and restoration behavior.
- Collected country references, dates, deduplication and caching.
- The inactive Rival template's 15 offline safety and behavior checks.
- Existing report generation, AI behavior and request pacing.

The initial combined run passed 82 of 83 checks. Its sole failure identified the obsolete renderer described above. After the removal was reconciled, all five report-standard checks passed. A further 32 report, AI and pacing checks passed. The unrelated previously recorded Studio parity and mission-router expectation failures were not changed or claimed resolved.

`node scripts/restore-research-data.mjs` verified all 18 archived inputs with zero restorations and zero repairs. Syntax checks passed for the Rival template, Next.js configuration and publication script. No build or deployment command was run.

## Synchronization evidence boundary

The supported path is the platform-managed link to `qlconsulting/tracegrid_app`, branch `main`. The workspace has no configured Git remote, and the app CLI has no manual GitHub synchronization command. Current API discovery exposes no linked-repository HEAD or sync-status operation; the GitHub-named APIs found concern skill import and skill refresh.

The reviewed changes can be committed for the managed link. A local commit, a clean tree or a later managed-source save does not by itself establish the resulting GitHub commit. Independent remote acknowledgement remains a separate verification step. No direct GitHub push, clone, connector call, guessed write endpoint or force update was used.
