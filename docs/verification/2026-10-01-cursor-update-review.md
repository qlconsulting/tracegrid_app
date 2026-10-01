# Cursor repository update review — 2026-10-01

Reviewed repository: `qlconsulting/tracegrid_app`.

Reviewed main: `af5f6db7f6469b89c880f2e4a6a0599c1cbec87b`. Managed workspace baseline: `093655198f39b81c94090d4f4666f91d70890d7a`. Their complete source trees match exactly. The prior mission-continuity release, `5734174c8a6903e2275f5b70756792cb385989b3`, is included in main's ancestry.

## Finding

**P2 — Learning status can stop refreshing before the post-mission review starts.**

Location: `components/tracegrid/MissionConsole.tsx:41`, introduced by the post-mission learning integration. Related sequencing: `lib/tracegrid/conductor/interactive.ts:520` saves the terminal checkpoint and publishes the mission repository before calling `learnAfterMission`; `lib/tracegrid/conductor/learning-review.ts:13` projects an ended mission without a claimed review as `pending`.

The Console polls accepted active missions and learning whose status is `running`. Once the saved mission is terminal, a `pending` review satisfies neither condition. If a status request lands between the terminal checkpoint and the learning claim, the poll loop stops. The execution-state effect refreshes once on becoming terminal but also stops if that second request lands in the same window. No later learning-state change can reach the browser without another request.

A controlled browser reproduction used the actual MissionConsole, mission handlers, durable store and interactive workflow, with fixture model/provider outputs. It paused just before the post-mission review claim, opened the Console after the mission's final checkpoint, then allowed the real review to complete. After more than two polling intervals:

- Saved learning status: `completed`.
- Visible text: “This mission has ended. Learning for all agents has not finished yet.” and “Retry learning”.
- GET requests before learning completion: **2**; GET requests after a further **6.5 seconds: 2**.
- Browser errors: **0**.

The completed mission result is preserved, and manual refresh retrieves the correct learning status. The issue is stale automatic progress and an unnecessary retry prompt. Recommend retaining read-only observation through the post-mission `pending` state, with a bounded policy for an unclaimed review, and adding a browser test for `terminal/pending → running → completed`. Polling must remain observational and must not start or retry learning.

Evidence: `/home/agent/workspace/outputs/reproduce-cursor-learning-poll.cjs`, `cursor-oct1-learning-poll-repro.json` and `cursor-oct1-learning-poll-repro.log`. The reproduction was successful; it was not added as a passing assertion that the behavior is correct. Runtime code was not changed during this review.

## Incoming updates

| Update | Merged, America/Los_Angeles | Effect |
| --- | --- | --- |
| [PR #94](https://github.com/qlconsulting/tracegrid_app/pull/94) — Keep approved missions running with concise collection plans | October 1, 2026, 7:39 AM | Lands the previously saved mission-continuity release in main. Preserves collector-first scheduling, independent saved steps, conceptual plan views, owner questions, and schema parity. |
| [PR #93](https://github.com/qlconsulting/tracegrid_app/pull/93) — Run learning for all agents after each mission ends | October 1, 2026, 7:46 AM | Defers learning throughout mission execution; saves outcomes and reads all agents' learning tables after the mission ends. Separates learning failures/retry from the saved mission result. |

The net change after `5734174` affects **31 files**, with **254 insertions and 161 deletions**. The governing agent loop now uses “Review mission feedback” and “Queue post-mission learning and remain available”; the optimizer mirrors those names as formula `axiom-forge-optimize/5`. The corresponding approval ledgers and integrity fingerprints were updated in Cursor's change.

No new login/OAuth implementation, credentials helper, request helper, schema, public/data asset, Netlify worker entrypoint or deployment configuration changes appear in this delta. The learning policy change intentionally supersedes the former post-collection review; the earlier review report describes its historical release rather than the current policy.

The repository's open-pull-request endpoint returned an empty list at review time. This is a repository observation, not a claim about unpublished work in Cursor.

## Verification

- GitHub's [Governance locks run 36878998034](https://github.com/qlconsulting/tracegrid_app/actions/runs/36878998034) completed successfully for the exact reviewed main commit. Its steps include plan review, manual specification inheritance, mission continuity, signed worker build, intake/submission recovery, provider behavior and governance locks.
- Independently reran **650 automated checks across 74 server test files: 650 passed, zero failed**.
- The replay subset used **12 controlled missions: 12 completed, zero failures**, with eight analysis runs, four extraction runs, three formatted deliverables and 12 final Conductor reviews. This is not a 1,000-mission replay claim.
- Existing browser suites passed at **1440 px and 390 px** for concise plans, saved questions, status-only refresh, leaving/returning to a completed mission, owner plan revisions and standard/manual configuration with immutable Agents outputs. These existing scenarios do not cover the newly reproduced pending-learning polling window.
- Lint passed across all **22 changed code/test files**, with zero errors or warnings.
- TypeScript retains the **same 23 pre-existing diagnostic locations and codes**, with no new diagnostics. The repository still does not have a clean type check.

Review artifacts are under `/home/agent/workspace/outputs/cursor-oct1-*`, including repository metadata, PR/CI details, implementation and test/document diffs, regression/browser logs, static-check results and the focused reproduction.

## Review scope

This was a repository review. No application runtime, login, OAuth, credentials, provider settings or deployment was changed. No GitHub comment, pull request, merge, direct push or publication was performed. Production deployment, login and live background scheduling were not verified. The review report is saved separately from the unchanged runtime source; the polling finding remains a follow-up.
