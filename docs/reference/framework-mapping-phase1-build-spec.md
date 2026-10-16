# Framework → GRIDLOCK mapping — Phase 1 build spec, schema change & seed mappings (16 October 2026)

Proceeding under Quintin's standing approval of the hybrid / report-enrichment-first model (recorded in `claude/framework-gridlock-mapping-proposal.md` §11). This is a **build spec and a reviewable seed** — it still changes no code, writes nothing to Teable, activates no baseline, and does not merge into the governed analyst paths. Where the proposal left sub-decisions open, I make the recommended call here and mark it **[my call — override freely]**.

Verified-current-behavior, proposed-design and open-questions stay separated, same as the proposal.

## 0. Where this sits

- The mapping proposal (`framework-gridlock-mapping-proposal.md`) is the *what/why* and the source-grounded matrix (now reconciled against the staged rows, §10 there).
- This doc is the *how to apply Phase 1 (Layer E — report enrichment)* safely: the smallest Teable schema change, the reader + tagging design against the real files, the lock, the flag, the rollout/rollback, and the acceptance gates.
- **Phase 2 (collection-hypothesis routing) is out of scope here** and stays gated on the "a routed non-read tool still needs exact-task approval" rule reaching `main`.

## 1. Decisions I'm taking under standing approval

1. **Lock: a dedicated `framework-tagging` lock** [my call — override freely]. Rationale: self-contained ledger, like the other governance locks; keeps framework tagging's hash set separate from prompt-hardening so a tagging change doesn't perturb the output-leak-guard lock and vice-versa.
2. **Add an `IDA Cyber` option to Report Sections** [my call — override freely]. Rationale: IDA's standard has a cyber item and matrix rows 21–22 (T0089, T0123) have no honest home in the current five sections. Small, additive.
3. **Tagging default: on, evidence-scoped** [my call — override freely], consistent with `framework-integration-proposal.md` §8.3 — a tag only ever attaches to an already-cited finding, so "on" cannot manufacture a claim.
4. **Seed the mapping table from the 22 Draft candidates** — delivered as an import file for your review (§5), **not** written by me.

## 2. Smallest necessary schema change (apply in Teable; admin action)

Additions to **TraceGrid Technique Mapping** (`tblmSAwuJRigFwl8xws`). All additive; no existing field changes.

| New field | Type | Options / note |
| --- | --- | --- |
| `Relation Type` | singleSelect | `Equivalence`, `Related`, `One-sided (DISARM only)`, `One-sided (ATT&CK only)`, `Conditional`, `No defensible mapping` |
| `Mapping Purpose` | singleSelect | `Report-enrichment`, `Collection-hypothesis`, `Both` |
| `Mapping Confidence` | singleSelect | `High`, `Medium`, `Low` |
| `Primary GRIDLOCK Category` | singleSelect | the 12 categories (the existing multi-select `GRIDLOCK Categories` becomes *secondary/all*) |
| `Observables / Evidence` | longText | what must be collected & cited to support the tag |
| `Benign & Disconfirming` | longText | benign explanations + disconfirming evidence |
| `Abstention Conditions` | longText | when to abstain rather than tag |

Also: add `IDA Cyber` to the **Report Sections** option set.

**Deferred (only when conditional many-to-many curation begins):** a child **Mapping Detail** table — `Mapping` (link to parent), `Primary Category` (single), `Collector` (single), `Report Section` (single), `Condition` (text), `Reach Expectation` (direct/broad). Interim rule until then: **one primary DISARM technique per row + explicit condition text in `Notes`**, because the parent's `DISARM Technique` / `ATT&CK Technique` are single links and a row's multi-selects must not be read as "every combination valid" (the brief's warning). Rows 21–22 (one DISARM → several ATT&CK) are the first real case that needs either the child table or the `Notes` convention.

**Identity:** key every row on framework + version + official ID. Each technique row carries `Import Key` + `Framework Version`; the `Mapping Key` convention `TGM-D<disarmVer>-<id>[+A<attackVer>-{ids}]` encodes it. Never join on a bare ID or name.

## 3. Phase 1 reader + tagging — design against the real code

> **Build verification corrections (16 Oct 2026, from reading current `main`):**
> 1. The output-leak guard (`output-leak-guard.ts`) is **fingerprint-locked, not in the analyst output path, and has no field allow-list** — Phase 1 does **not** touch it. Report content reaches the browser only inside the protected PDF via the `report.ts` builders, and `outcomeOf` (the JSON shape gate) is **not** widened; tags render through the builders.
> 2. The analyst services may import **only** `@/lib/tracegrid/intelligence/frameworks` from the intelligence layer (`tests/tracegrid-analyst-workspace.test.ts`). So the mapping reader is exposed **through `frameworks.ts`** and tags render via the `report.ts` builders — the services never import `framework-mapping.ts` or `framework-types` directly.
> 3. Journaling uses the **NoCodeBackend journal** in the intelligence layer, **not** `createRuntimeRecord` (Teable + `verification-`-only) and not from a service.
> 4. Framework reads are Teable **REST GETs** via `framework-transport.ts`, **not** `queryRuntimeRows`. Only `output-leak-guard.ts` is fingerprint-locked among the files Phase 1 touches; the services, `frameworks.ts` and the `report.ts` builders are unfingerprinted but bound by behavioral + import tests.
>
> **Status:** the reader core is **built, tested (5/5) and pushed** on `claude/framework-tagging-phase1` — `lib/tracegrid/intelligence/framework-mapping.ts` (`import 'server-only'`; `loadReviewedMappings(read)` over an injected page reader + `tagsForReferences(mappings, references)`; public-safe projection) and `tests/tracegrid-framework-mapping.test.ts`. The skeleton below is the original sketch; the shipped reader is the authority.

**Verified anchors** (current `main` `9b8583e`): catalog reader `lib/tracegrid/intelligence/framework-catalog.ts` (`loadFrameworkDictionary`, Active-Baseline gating, `take:100` + offsets, re-reads the registry to reject mid-read activation); Teable reads go through `queryRuntimeRows` (`lib/tracegrid/runtime/native-data.ts`, shared budget pacing); consumers are `lib/tracegrid/analyst/information-domain/service.ts` and `lib/tracegrid/analyst/entity-search/service.ts` (both already inject `frameworkContextForRun` as `readFrameworks`); write-guard `assertFrameworkWriteForbidden` already refuses all nine framework tables incl. the mapping table; the lexical reference selector is `frameworks.ts:38-42` (24/36). None of these reference the mapping table today.

**New file — `lib/tracegrid/intelligence/framework-mapping.ts` (server-only, governance-locked).** Reader contract, modeled on `framework-catalog.ts`:

```ts
'use server';
// Reads TraceGrid Technique Mapping (tblmSAwuJRigFwl8xws), REVIEWED/APPROVED rows only,
// whose linked DISARM/ATT&CK technique is itself an Active Baseline row. Projects a
// PUBLIC-SAFE tag shape; never exposes collectors, GRIDLOCK categories, or Notes.
export type FrameworkTag = {
  frameworkId: string;        // e.g. "T0143.002" or "T1566"
  framework: 'DISARM' | 'ATT&CK';
  version: string;            // from the linked technique's Framework Version / Import Key
  name: string;
  relationType: string;       // Related / Equivalence / ...
  confidence: 'High'|'Medium'|'Low';
  reportSections: string[];   // IDA Narratives, ... , IDA Cyber
  publicSummary: string;      // <=280-char Analyst Summary of the linked technique
  // server-only, NOT projected: collectors, gridlockCategories, mappingPurpose, notes,
  //   observables, benign, abstention
};
export async function loadReviewedMappings(read): Promise<FrameworkTagInternal[]>; // full row incl. server-only
export function publicTag(t: FrameworkTagInternal): FrameworkTag;                   // drops server-only fields
```

- **Gating:** `Curation Status ∈ {Reviewed, Approved}` **and** the linked technique's `Baseline Status = Active Baseline`. A Draft mapping, or a mapping to a Staged/unapproved technique, is never used. (So nothing fires until you both curate a row to Reviewed *and* activate the technique's baseline — two independent owner gates.)
- **Reads** through `queryRuntimeRows` with the shared Teable budget; cache per process with a short TTL (the mapping set is small and global); on failure return empty + a notice, never throw into a run (same discipline as the catalog reader).

**Tagging logic (locked), Layer E only.** In the two analyst services, *after* a finding is observed and cited, look up reviewed mappings for that finding's technique and attach `publicTag(...)` to the relevant report item:
- `information-domain/service.ts` — Narratives, Information Integrity, Audience Lines, and the new **IDA Cyber** items.
- `entity-search/service.ts` — Authenticity & Content Reliability, Influence Exposure.
- The mapping's `Collectors` / `GRIDLOCK Categories` / `Mapping Purpose` are **read but never used in Phase 1** (they exist for Phase 2) and never leave the server.
- **Evidence, not the mapping, decides the tag.** No cited evidence → no tag (an un-cited tag is a defect, per the proposal's acceptance gate).

**Leak safety (corrected).** A tag carries DISARM/ATT&CK **ID + name + public summary + confidence + report section** only; collectors, categories, routing, Notes and the server-only longText fields are never read into the tag by the reader (enforced by the reader's public-safe projection and its unit test). **Do not edit `output-leak-guard.ts`** — it is fingerprint-locked, is not on the analyst output path, and has no field allow-list to extend. Report content reaches the browser only inside the protected PDF via the `report.ts` builders; `outcomeOf` is not widened with tag JSON.

**Journaling (corrected).** Per-run applied tags → the **NoCodeBackend journal** (`lib/tracegrid/runtime/nocodebackend-journal.ts`), written from the **intelligence layer** (e.g. `frameworks.ts`, which already holds the NCB client) — **not** `createRuntimeRecord` (that is a Teable escape hatch restricted to `verification-` rows) and **not** from a service (the import boundary forbids a service importing the runtime journal).

## 4. Lock, flag, rollout, rollback

**Lock — new `framework-tagging`** [my call]:
- New doc `docs/governance/framework-tagging-lock.md` listing the hashed files: `lib/tracegrid/intelligence/framework-mapping.ts`, the `frameworks.ts` exposure, and the tagging insertions in the two `report.ts` builders. (It does **not** hash `output-leak-guard.ts` — that stays under prompt-hardening, untouched.)
- New test `tests/tracegrid-framework-tagging-lock.test.ts` with the approval fingerprint, modeled on the intake-ingestion / report-standard lock tests.
- CODEOWNERS + `.github/workflows/governance-locks.yml` + `.cursor/rules/owner-governance-locks.mdc` entries, as the other locks have. (Note: `teable.md` must reference the lock doc path if the intake-ingestion lock's style is copied — but that is a *new* lock's own reference, unrelated to the current `teable.md` regression you chose to leave.)

**Flag:** `FRAMEWORK_TAGGING_ENABLED` (owner/env gated). Off = today's behavior byte-for-byte (reader never called). On = Layer-E tags appear.

**Rollout (each step owner-gated; none automatic):**
1. Apply the §2 schema change (admin, Teable).
2. Import the §5 seed as Draft; curate rows to **Reviewed**; activate the DISARM/ATT&CK baselines you want live.
3. Build the reader + tagging + lock behind the flag (this is the code step — I'll put it on a draft branch on your word).
4. Shadow-eval per proposal §6 (dev vs held-out; abstention ≥ 0.95; every tag cited; zero internal-field leaks).
5. Enable the flag.

**Rollback:** flip the flag off — the reader is additive and side-effect-free, so disabling reverts exactly to current analyst output; the lock and schema fields are inert without the flag.

## 5. Seed mappings (review file, not written to Teable)

The 22 Draft candidates from the proposal §4, reconciled against the staged rows, are rendered as an import-ready file (`framework-technique-mapping-seed-DRAFT.csv` / `.json`, delivered in chat) with: `Mapping Key`, `DISARM Technique` (ID + name), `ATT&CK Technique(s)`, `Relation Type`, `Mapping Purpose`, `Mapping Confidence`, `Primary GRIDLOCK Category`, `Secondary GRIDLOCK Categories`, `Collectors`, `Report Sections`, `Observables / Evidence`, `Benign & Disconfirming`, `Abstention Conditions`, `Curation Status = Draft`, `Notes`. Every row is **Draft**; rows 21–22 carry their several ATT&CK IDs in `Notes` pending the child table.

You (or an admin) review and import these; I don't write to Teable. Importing Draft rows changes no runtime behavior (the reader uses Reviewed/Approved only).

## 6. Still open (unchanged)

- Catalog **activation** timing (the baselines are Staged; tagging needs the linked technique active).
- **Overlay authorship** (who curates the mapping table — you only, or admins).
- Whether to build the **child Mapping Detail table** now or run the interim one-primary-technique rule.
- Phase 2 remains gated on the execution-rule change.

**Next concrete step:** apply the §2 schema change and import the §5 seed at your convenience; say **“build”** and I'll put the flagged, locked Phase-1 reader + tagging on a draft branch (no merge, no activation) for Cursor review — same pattern as the GRIDLOCK fixes.
