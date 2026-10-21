# GRIDICON managed automation approval and verification — 26 September 2026

Owner instruction: “For the GRIDCON lock, I give approval for Teable to manage automation to ensure it can run consistently”. GRIDCON refers to the existing GRIDICON job. This supersedes the operational approval blocker recorded in the earlier automation activation report.

## Managed schedule

- Routine: `rtnF4vdCY4I8htSN0az`, **TraceGrid GRIDICON weekly convergence**.
- Schedule: Mondays at **09:30 America/Los_Angeles**, starting **28 September 2026**; daylight-saving time follows the timezone.
- Configuration and full run instructions: `automation/gridicon-routine.json`.
- The routine downloads the latest saved TraceGrid app snapshot through Teable, checks governed hashes, prepares an isolated Python virtual environment with pinned dependencies, runs convergence, and attaches receipts and candidate artifacts to its run conversation.
- Teable's routine execution service is independent of app Preview and production publication. No GitHub credential or external runner is needed. The routine's alert contact is Quintin.

## Approved changes

`automation/gridicon-weekly.mjs` now executes Python in a temporary sandbox copy, removes stale copied output before execution, checks the final report and candidate metrics, and returns a failing exit code for child failure, timeout, missing output or threshold failure. Receipts have unique per-run paths. A local lock and the routine service's overlap rejection prevent duplicate executions. Changed candidates are retained for review. Timestamp-only differences do not falsely indicate scoring changes.

The production lexicon, loader, scorer, handoff enricher and badge remain byte-unchanged. The governance document records the standing operational approval. The lock test now actually enforces hashes for the weekly runner and governance document, which were listed as governed but absent from the previous hash map. Production artifact promotion still requires separate owner review.

## Initial verification

- Real local convergence: **PASS**, five iterations, 912 ms on this sandbox.
- English regressions: **0**; runtime failures/exceptions: **0 / 0**.
- Cross-cultural variance: **0.019587**, below **0.02**.
- Benchmark coverage: **100%**, above **98%**; perturbation out-of-bounds: **0**.
- Production SHA-256 before and after: `7f6448e33d054b7dcd41657d7072a644adc63ed0038208399c7ece01c4b4d5ba`.
- Candidate scoring content matches production; no promotion or hash change was needed for scoring data.
- Nine runner tests passed, including child failure, missing Python, timeout, stale output, strict metric checks, candidate review, unique receipts and overlap rejection.
- Two governance-lock tests passed, including the dependency-free Node invocation used by the routine. Scoped ESLint passed.

## Activation status

Teable confirmed the routine is **active**, with its next run at **2026-09-28T16:30:00.000Z** (Monday, 09:30 Los Angeles). There is no unpublished routine draft. The three existing daily maintenance workflows remain active.

The first timer-driven execution is pending. The real convergence receipt above is from this app workspace, not from the routine service. During setup, Teable's source-download endpoint still served the previous saved app version; the committed runner becomes available through the app's normal version save. An immediate routine run against that older snapshot was deliberately not submitted. Scheduled execution downloads the latest saved source and fails visibly if the approved runner, dependency file, tests or governed hashes are missing. No successful routine execution is claimed before its run receipt exists.

The exported snapshot was checked to include the Python sandbox, lexicon, benchmark seed and governance tests, so those source types are supported by the download path. The approved source changes are committed together for the normal app-version handoff; production publication is not required for this routine.
