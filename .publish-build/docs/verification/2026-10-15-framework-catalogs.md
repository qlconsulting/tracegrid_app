# Framework catalog verification — 2026-10-15

## Result

Nine tables were created. The imported data contains 1,336 catalog rows, three verified **Staged** registry rows and zero private mapping rows. Approved By and Approval Date remain blank. Nothing was activated or published.

| Verified item | Result |
|---|---:|
| Catalog scalar differences | 0 |
| Relationship/platform/status discrepancies | 0 |
| Relationship references checked | 8,157 |
| Explicit DISARM Blue→Red links | 392 |
| ATT&CK mitigation→technique links | 1,477 |
| ATT&CK parent links | 479 |
| Empty Active Baseline views | 8 |
| Additional configured views | 27 |

The official pins, licenses, table IDs, source caveats and activation procedure are documented in [the catalog guide](../reference/framework-catalogs.md).

## Runtime verification

- 92 framework/intelligence/analyst tests passed, including 14 focused framework tests.
- 71 governance-lock and archive tests passed.
- Three client dictionary tests passed using the client-compatible test runner.
- Focused ESLint checks passed.
- Unauthenticated `GET /api/intelligence-dictionary` returned HTTP 401.
- An offline reader check against every imported source row returned 1,336 records and three simulated active baselines in 20 bounded reads. The simulation changed only in-memory fixtures; it did not activate a live version. The resulting dictionary was 728,809 bytes; summaries were at most 280 characters.
- A live read with the app's credentials returned zero active rows and all three frameworks awaiting activation. Reopening its NoCodeBackend session snapshot through another store instance performed no second Teable load. No catalog writes occurred in this check.

Tests cover absent, unapproved, unverified and duplicate active versions; staged exclusion; bounded pagination; record count and version checks; activation during a read; public-only projections; session isolation and concurrent claims; corrupt/missing snapshot parts; missing journal storage; pre-dispatch audit failure; actual HTTP outcomes; finalization failure; and mission/contradiction write refusal.

The application offers a compact public subset to Information Domain Analysis and Entity Search. It does not read or expose Table 9. Framework snapshots persist only in the existing NoCodeBackend journal and do not change `durable-store.ts`.

## Preserved incoming work

Before application edits, the workspace was reconciled with managed version **267**, source receipt `e53fa7c47c587161a9312f476518be1d936595c4`. The source snapshot contained 1,939 files. The reconciliation copied 117 changed/new files and preserved six intentional retirements, including the owner-approved older IIR retirement. It retained two live schema differences and 531 additional live table-context entries.

Seventy-seven initial source-preservation checks passed. A second complete managed-source download before saving had **zero changed, added or removed files** against the preserved source snapshot. Local history was also preserved in a Git bundle. The private repository's independent HEAD was unavailable through unauthenticated GitHub (404); this verifies the latest platform-managed source, not a separately authenticated GitHub HEAD.

## Existing verification limits

The deferred-learning storage-boundary test still fails because its expected caller-scope refusal is preceded by a missing NoCodeBackend journal fixture. The identical failure was reproduced in an isolated, untouched managed-version-267 checkout. It remains tracked under the existing intake verification blocker.

A focused TypeScript run using the project's compiler settings reported eleven diagnostics in unchanged intake/journal modules (`chat-prefill.ts`, `prefill.ts`, `suggestion-grounding.ts`, `nocodebackend-journal.ts`). It reported no framework-module diagnostics. The complete application is therefore not represented as type-check clean. An earlier ad-hoc strict configuration was diagnostic only and is not the project's validation result.

`pnpm build` was not run because this repository's build command invokes publication. No deployment, listener reactivation or TaskMagic execution was performed.

## Native access enforcement

After the owner explicitly chose native Teable controls, the exported configuration was edited, diffed, dry-run checked, applied and enabled. Final raw API readback verified authority matrix `autZu4R4mb2N5EbscB3` and two enabled roles:

- Default `Framework Reference Readers` (`aurLp98pP3jNHXtejOB`): eight public catalog grants, viewer access, Active Baseline row filters and permitted active/grouped views; no mapping or unrelated resource grants.
- `Existing Routine Data Access` (`auryvNzWTjYZsyHgFCc`): both existing routine bots retain record access on all 629 unrelated tables and access to the six existing app/workflow nodes. The eight catalogs are read-only; the mapping table is absent.

Raw grants disable catalog create/update/delete/archive/import and view mutations. Both owners remain owners. Enabling the matrix automatically adds the current owner as a matrix administrator; no bot or additional collaborator became an administrator. The collaborator list and original base roles were unchanged.

Teable caps matrix roles at Editor: the routine bots no longer have Creator-level table/field management. Their approved routines were inspected and do not require schema mutation. Unassigned future native collaborators receive catalog-only access; new unrelated tables require deliberate grants. No routine was edited or executed.

A fresh app-token session read after native enforcement returned zero active entries and all three staged baselines; the second store instance reused its saved snapshot without a second catalog load. Final registry readback confirmed all three Import Verified flags, Staged status and empty owner approval fields. The mapping table remained empty.

Verification checked enabled native configuration, raw per-table actions, filters, views, members and the app-token read. No separate non-admin session was impersonated, and no test catalog writes were attempted. Owners/admins intentionally bypass native restrictions, so the application write guards remain required.

## Evidence package

Evidence is preserved outside the repository at `outputs/framework-catalogs-20261015`: original specification and source files, checksums, per-request audit receipts, field/view metadata, paginated record readbacks, relationship verification, final Staged registry readback, live session verification, test logs, the preserved incoming source and source-comparison receipts. Successful provider writes were not repeated because of local response-shape or process-argument errors.
