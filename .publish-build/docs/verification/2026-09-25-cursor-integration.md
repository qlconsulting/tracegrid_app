# Cursor update integration — 2026-09-25

The received updates are reconciled with owner plan review, independent QA, the current provider bindings and saved mission history. This review also repaired a completion failure revealed by realistic per-source QA receipts.

## Reviewed source and scope

- Started at clean `a171ac2` (`Require owner review before mission execution`), above `b0a7fae` and received Cursor PR #38 merge `ee24c8851c2fe472c46960bfa0a967b35dacb12e`.
- Downloaded the latest saved TraceGrid app snapshot through the platform. All 434 files matched the starting checkout. The already-received plan chat, ScrapeCreators direct connection and source-linked research skills were present.
- Additional workspace changes arrived during review: Command Source Reference, Country PMESII, country tailoring, maintenance scripts and their Conductor integration. The refresh overwrote several in-progress corrections. Preserved the incoming files, then reapplied the corrections to the current versions.
- These additional files were reviewed as received workspace content. Their separate remote PR/commit provenance was not exposed. The supported linked-app interface did not expose a fresh remote-main/open-PR/check listing. This report does not claim that every remote draft was examined or merged.
- Used the app's existing synchronization path. No GitHub credential request, manual clone, push, remote merge, publish or deployment was performed.

## Repairs

1. **Completion across independently reviewed sources.** A three-source mission passed each QA review but failed the final save because the store examined only the last receipt. Completion now combines the QA receipts after the latest successful consolidation. Each receipt must belong to this mission and the QA agent and have a persisted successful cognitive outcome. Missing coverage, failed QA, foreign receipts, stale packages and a later failed Conductor report are rejected. Conductor acceptance must follow the current QA reviews. Reports citing evidence outside the package settle as blocked, with their execution lease released.
2. **Cursor replay compatibility.** The engine replay previously expected signed machine submission to complete without human acceptance. It now creates an owner-bound controlled mission, verifies zero collector tasks, mission grants and dispatches before acceptance, explicitly accepts the current version, then advances. Signed-machine refusal remains covered separately.
3. **Useful bounded sampling.** The default engine sample is 288 deterministic contract cases; a million iterations remains an explicit `ENGINE_RUNS` option. Fixed the stride that sampled only 11 of 22 deliverable formats. The sample now covers all formats and agent routing. Synthetic contract checks are labeled separately from controlled execution and in-memory learning records.
4. **Integration types.** Corrected partial source-scope typing, inferred workflow/evidence types, source-replica return types, catalog readonly-array narrowing and typed routing fixtures. Incomplete source drafts do not implicitly select skills.
5. **Reference checks and caching.** The app's directory scrub now uses existing public-URL validation, public DNS/socket pinning and checked redirects. Its route no longer injects unrestricted `fetch`. New checks stop before the 30-second read budget expires, at a maximum of 40 rows. Mission reference reads share a 60-second cache and clear failed reads.
6. **Country update guards.** New outlet discovery and PMESII updates reject private and credential-bearing URLs. PMESII corrections reject future publication dates and quotes naming only a different covered country. Existing validation and cell-guideline requirements remain.
7. **Maintenance capacity and truthful handoffs.** The directory script prioritizes unchecked/oldest due rows and scales its daily batch to one seventh of the directory, between 80 and 120. A controlled seven-day replay checks all 687 catalog entries. Country-update output is a planning proposal; it does not submit missions, authenticate a scheduler, approve a plan or generate agent definitions. Corrected prompts and documentation that implied automatic Conductor execution. Existing maintenance and the 77 approved monitor assignments remain separate.
8. **Data context.** Read the existing Country PMESII table and all 13 field definitions, confirmed the code's IDs and SQL names, and added its local schema/context entry. No table, field or record was created or modified by this review.

## Verification

**139 distinct targeted tests passed** across the integration, Conductor, plan review, source handoff, skills, direct providers, routing, context/maintenance, lifecycle and accepted-workflow suites. Follow-up runs repeated only suites affected by later changes.

- 288 pure intake contract cases: zero failures, all 22 deliverable formats, all 12 agent routes.
- Two controlled accepted engine workflows, including three separately reviewed sources, plus 12 isolated agent-failure cases. Success and Failure outcomes were verified in an in-memory learning repository for every agent; live learning-table writes were not performed.
- Six additional accepted workflow replays: six completed, four analyzed, two extracted artifacts, two packaged deliverables, six Conductor reviews.
- Receipt rejection checks: missing source, failed QA, foreign mission, missing consolidation, stale package, and later failed report. An invalid Conductor citation also leaves a settled blocked run.
- Seven simulated daily directory batches covered 687 entries, stayed within the 120-row cap, used manual redirects and sent no authorization header to outlet pages.
- Scoped ESLint and `git diff --check` passed.
- Authenticated Chromium Preview: `/agents`, `/planner`, `/mission` returned 200; registry contained `a1` through `a12`; Collection retained Information Conduit Map; at a 390-pixel viewport the document width was 390. No page errors, attempted mission/maintenance writes or live mission writes.
- The first browser probe returned to login because it switched from the public Preview host back to loopback after sign-in. The session cookie was correctly bound to the public host. The corrected probe stayed on that host; no authentication code was changed.

The current TypeScript check reports **four remaining diagnostics**, down from the starting 33: the two generated OAuth callbacks, `lib/auth.ts` and locked `lib/credentials.ts`. No application integration or test-module diagnostics remain. This is not a clean production-build claim.

## Operational limits

The maintenance source is integrated; its deployment/activation and timer execution were not performed or verified here. The script's `conductor` output still needs an authorized consumer and an owner-approved mission. The standalone signed protocol still cannot accept on behalf of a person.

This review did not start, accept, resume, replan or close a live mission; perform paid generation; crawl live outlets; change credentials; or alter saved reports or monitor allocations. Controlled results establish implementation behavior, not live provider readiness or unrestricted mission completion.

Previously documented issues outside these repairs remain relevant, including per-item versus aggregate source-category coverage, persistence of filtered evidence IDs, source identity/replica accounting, and geographic ownership in older command-site helpers. The incoming independent reference catalog does not by itself repair every older geography caller.
