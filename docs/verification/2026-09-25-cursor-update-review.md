# Cursor update review — 2026-09-25

Reviewed the connected private repository `qlconsulting/tracegrid_app`. GitHub main was `7dc08001b1063a7c45d22d570557f29bb983963f`, including the active Rival Ads daily schedule and the latest mission-relevance filter. The local review baseline was `1f6c378` (the subsequent platform synchronization). No application changes, GitHub comments, merges, pushes, deployments, mission runs or scheduled-job replays were performed during this review.

## New Cursor drafts

| PR | Reviewed head | Scope | Assessment |
| --- | --- | --- | --- |
| [31](https://github.com/qlconsulting/tracegrid_app/pull/31) | `fee83d8a56f67d94811e62d69d4076736f01910b` | Expands ingestion replay to one million iterations over 40 synthetic passages. | Test-only change. Fix the known-fixture sampling issue below; repetition counts do not establish live model accuracy. |
| [32](https://github.com/qlconsulting/tracegrid_app/pull/32) | `592ef8c15bcddb9e2b15ce2be0eedb9001455bcb` | Fills intake suggestions from supported source quotations. | Hold for source-category correction: a Canadian government source can replace a correct foreign-government suggestion with US government. |
| [33](https://github.com/qlconsulting/tracegrid_app/pull/33) | `18caa47120826477d57b7ce733a9a6d33108b6df` | Reads command and country websites before planning; fixes planning perspective to the United States. | Hold: syntax errors, incompatibility with the current country allocation, and automatic reads outside the current relevance filter. |
| [34](https://github.com/qlconsulting/tracegrid_app/pull/34) | `c07acdea2e026bd90e9b88870a51d8d10b4289fd` | Adds tailoring/tasking/render replay tests and changes same-source duplicate handling. | Selected supplied offline tests pass, but source-identity edge cases need correction before adopting the runtime change. |

All four were **open drafts** at readback. GitHub check-run and classic commit-status lists were empty for the reviewed heads. GitHub reporting a clean merge does not establish test success or compatibility.

PR 34 advanced during the check. The latest reviewed commit is the one above; the review includes its additional duplicate-handling changes, rather than treating the PR as tests only.

## Findings

### P1 — PR 33 introduces planner syntax errors

The new single-quoted plan instruction contains unescaped apostrophes in `country's` and `government's` in [conductor/clients.ts, line 70](https://github.com/qlconsulting/tracegrid_app/blob/18caa47120826477d57b7ce733a9a6d33108b6df/lib/tracegrid/conductor/clients.ts#L70).

The TypeScript parser produced **32 syntax diagnostics** from this exact downloaded file. This is a compile blocker independent of the existing platform type diagnostics. Escape the text or use a suitable string literal, then validate the integrated application.

### P2 — PR 32 overwrites a correct source category with an unsupported US classification

[The new source cues](https://github.com/qlconsulting/tracegrid_app/blob/592ef8c15bcddb9e2b15ce2be0eedb9001455bcb/lib/tracegrid/intake/prefill.ts#L43) classify generic `municipal`, `utility board`, `city council`, and `government report` text as `us-government`. [The completion function](https://github.com/qlconsulting/tracegrid_app/blob/592ef8c15bcddb9e2b15ce2be0eedb9001455bcb/lib/tracegrid/intake/prefill.ts#L83) then removes an existing proposed category if its heuristic does not reproduce it.

Controlled reproduction used a source explicitly mentioning the Toronto utility board, Ontario, Canada, and a pump replacement, with two supporting quotations. The analysis was supported. Current main retained the supplied `foreign-government` suggestion; the draft replaced it with `us-government`.

Human-owned form fields remain protected by the existing adoption logic, but the generated suggestion is wrong and could misdirect subsequent collection if accepted. Preserve already grounded suggestions and require actual geographic support for the US/foreign distinction. The claim that this fills only empty suggestions is also too broad for the current implementation.

### P2 — PR 33 derives military geography from mutable ad-monitor coverage

[The country-to-command map](https://github.com/qlconsulting/tracegrid_app/blob/18caa47120826477d57b7ce733a9a6d33108b6df/lib/tracegrid/combatant-command-sites.ts#L69) is generated from `COMBATANT_MEDIA`. That list was intentionally changed when Rival Ads rejected CU, RU, IR and KP. An advertising serving-location limitation must not remove those countries from geopolitical ownership lookup.

Running the draft's command-site module and four tests against the **current application catalog** produced **1 pass / 3 failures**: Iran is absent, so its expected CENTCOM and government-page results disappear. These are integration results on the current catalog, not a claim that Cursor used the same catalog on its older branch. Use an independent authoritative country/command map and preserve the approved 77-monitor substitutions.

### P2 — PR 33 starts website reads from a country mention without task/source relevance

[The interactive planner](https://github.com/qlconsulting/tracegrid_app/blob/18caa47120826477d57b7ce733a9a6d33108b6df/lib/tracegrid/conductor/interactive.ts#L95) calls `readPlanningContext` before the cognitive planning stage; the signed service does the same. Selection uses mission geography, without checking the requested source categories or the current media/task relevance filter. The returned text also imposes a fixed US planning perspective.

An injected-reader reproduction of **“Calculate payroll tax in Canada.”** requested the NORTHCOM homepage, its press releases, and Canada's government homepage. No actual websites were contacted in this reproduction. The current saved-media reference filter supplies no media context for that unrelated task.

Reconcile this feature with the user's requirement: maintenance runs daily independently, while information is referenced during a mission only when relevant. If separate official-site collection is desired, it must respect mission purpose, requested source categories, the execution budget, and the normal collection/verification boundaries. These new pre-planning fetches do not create Rival Ads monitors, but they are additional mission-time reads.

### P2 — PR 34's source identities can both collapse distinct pages and retain same-source repeats

[The new identity function](https://github.com/qlconsulting/tracegrid_app/blob/c07acdea2e026bd90e9b88870a51d8d10b4289fd/lib/tracegrid/conductor-routing.ts#L125) prioritizes a source identifier, then a top-level URL, then publisher. It removes the entire query and lowercases the entire URL.

Two controlled routing examples produced:

| Input records with the same digest | Displayed collection records |
| --- | ---: |
| Different publishers and `https://example.org/article?id=1` versus `?id=2` | 1 — the meaningful page identifiers were discarded. |
| Same publisher, with a top-level URL on one record and the same URL inside the other record's text | 2 — one identity was a URL and the other a publisher. |

This affects routed UI counts and visibility, not deletion of underlying evidence records. Normalize only known tracking parameters, preserve meaningful path/query identifiers, and reconcile identity representations consistently. A different publisher or URL also does not establish source independence; existing claim-governance rules still apply.

The draft intentionally removes same-source repeats from the visible deduplication queue. That is a behavior change in addition to the replay tests.

### P2 — PR 31's known-control loop visits only four of its eight fixtures

The known-case branch runs only when `i % 10 === 0`, but selects `known[i % known.length]` with eight fixtures. The visited indices are **0, 2, 4, 6**; indices 1, 3, 5 and 7 never exercise that branch. Cycling on the known-case iteration counter would cover all eight.

The random/generated branch does cycle over all 40 passages. This finding concerns the eight specifically constructed supported controls, not a claim that half the entire passage corpus is missing.

## Independent verification

Changed files were downloaded by immutable commit SHA and reviewed in detached temporary worktrees based on the current local app. They were not applied to the user's working tree.

- **PR 32:** 19 intake-prefill/ingestion tests passed. The additional Canadian-source classification reproduction above exposed a case absent from those tests.
- **PR 33:** 1/4 command-site tests passed on the current catalog; all three failures concern Iran. Separate syntax parsing of its exact client module yielded 32 errors. The unrelated-country planning reproduction used an injected reader and made no network requests.
- **PR 34 final reviewed head:** four selected offline tests passed: 16 mission templates/12 agents with 100 deterministic replays; 10,000 tasking/validation scopes; 10,000 rendered snapshots; and the routing regression. The separate identity reproductions exposed cases absent from those tests.
- **PR 31:** reviewed the complete patch and reproduced the fixture-index sequence. Its million-iteration suite was not rerun.
- PR 34's million-iteration tailoring loop and 114-target live-page suite were not rerun. Its reported live page totals remain Cursor's reported result, not independently confirmed results from this review.
- The “QA passed” count in the tasking replay parses constructed QA records; it does not invoke an independent QA agent. The rendering replay tests routing/view-model helpers and a local report-shape helper, not browser rendering. These are useful deterministic checks, not proof of live AxiomForge generation or completed operational missions.

## Already merged and unchanged work

Cursor PRs [28 — mission tool map](https://github.com/qlconsulting/tracegrid_app/pull/28), [29 — Combatant Media foundation](https://github.com/qlconsulting/tracegrid_app/pull/29), and [30 — live Mission Conductor UI](https://github.com/qlconsulting/tracegrid_app/pull/30) are merged and represented in the current app history. Subsequent Rival Ads activation and mission-relevance changes are also on GitHub main.

Previously reviewed PRs 23–27 remain open drafts at the same reviewed heads. Their earlier review has not been superseded by new commits. In particular, PR 27 remains the older URL-intake draft; main already contains the later direct-retrieval/CBS repair.

Recommendation: fix the small PR 31 sampling issue, hold PRs 32–34 for the findings above, and preserve the current working source-intake, direct-provider routing, daily automation and mission-relevance behavior during any future reconciliation.
