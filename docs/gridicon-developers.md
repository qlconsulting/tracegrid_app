# GRIDICON developer reference

Informational only.  Nothing in this file is imported by TraceGrid, referenced by tests, or consumed by any runtime path.  It exists so a developer can understand how GRIDICON is built and how to safely reason about changes.  The authoritative constraints live in `docs/governance/gridicon-lock.md`; if this document ever disagrees with the lock, the lock wins.

---

## 1. Overview in one paragraph

GRIDICON is a cross-lingual VADER extension for TraceGrid.  It measures one already-validated quotation and returns four VADER numbers (`neg`, `neu`, `pos`, `compound`), a framework category (one of `neutral`, `polarization`, `deception`, `bias`, `misinformation`, `disinformation`, `threat_or_defense`), a confidence in `[0, 1]`, a cross-cultural peer bucket, the tokens it activated, an English-regression certification flag, and a fixed boundary notice.  It covers 19 low-resource and mid-resource languages plus English.  It is a measurement, not evidence.  It does not search, translate, or judge intent.  It is hard-governed: nine files are hash-locked, and only one automation is allowed to promote a new lexicon without owner approval, and only for the lexicon JSON.

## 2. Design principles

Every change to GRIDICON is evaluated against these principles.  They are not negotiable inside Cursor or Teable without owner approval.

1. **Measurement, not judgement.**  GRIDICON attaches numbers and a category tag to a validated quotation.  It never adjudicates truth, intent, coordination, sample validity, or population consensus.  Those belong to a6, a9, a10, and a12.
2. **English is sacred.**  Any change that regresses VADER's compound score on the 22-string English validation set is a hard failure.  Convergence gate: `english_regression == 0` with `max |Δ| == 0.0`.
3. **Cross-cultural equivalence is a mathematical property.**  Semantic-equivalent tokens across the 19 covered languages must produce compound scores whose σ across the bucket is below 0.02.  The convergence loop enforces this and pins tokens where VADER already has an opinion (English overlap).
4. **Coverage or a gap, never a lie.**  If a language is not covered, the handoff carries no `gridicon` block and a6 logs one line in `gaps`.  There is no silent partial measurement.
5. **Boundary notice is inviolable.**  The exact string on `GRIDICON_BOUNDARY_NOTICE` (in `lib/tracegrid/vader/gridicon-handoff.ts`) rides on every serialization and every UI render.  Paraphrasing it fails QA/QC.
6. **One entry point, one exit point.**  The only supported way to attach a GRIDICON score is `attachGridiconToHandoff` in `lib/tracegrid/vader/gridicon-handoff.ts`.  The only supported UI is `components/tracegrid/GridiconBadge.tsx`.  New consumers may add call sites of the enricher and new placements of the badge.  New consumers may not fork the scorer or the enricher.
7. **Private channels are always excluded.**  WhatsApp, Signal, Discord, Telegram, and WeChat never receive GRIDICON scoring, in any code path, in any deliverable, on any surface.
8. **Locked by SHA-256.**  Nine files carry frozen hashes enforced by `tests/tracegrid-gridicon-lock.test.ts`.  Drift on any of them fails CI.  Only the weekly automation may bump one specific hash under one specific condition.

## 3. System architecture (layered stack)

```
┌───────────────────────────────────────────────────────────────────────┐
│  UI layer                                                             │
│    components/tracegrid/GridiconBadge.tsx                             │
│    - reads gridicon block from a handoff record                       │
│    - renders neg/neu/pos/compound, framework_category, confidence,    │
│      cross_cultural_group, activated_tokens, boundary_notice          │
└───────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ handoff record with .gridicon block
┌───────────────────────────────────────────────────────────────────────┐
│  Runtime consumer layer                                               │
│    lib/tracegrid/conductor/*                                          │
│    a6 calls attachGridiconToHandoff after validation verdict          │
│    a9, a10, a12 read the block; only cite, never regenerate           │
│    a11 (QA/QC) invokes gridicon-deliverables.ts guards                │
└───────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ scoreWithGridicon(text, language)
┌───────────────────────────────────────────────────────────────────────┐
│  Runtime scorer layer                                                 │
│    lib/tracegrid/vader/gridicon-score.ts                              │
│    lib/tracegrid/vader/gridicon-handoff.ts                            │
│    lib/tracegrid/vader/gridicon-deliverables.ts                       │
│    - registers GRIDICON entries into the shared VADER lexicon once    │
│    - computes framework_category via weighted bucket score            │
│    - never mutates its input; produces immutable results              │
└───────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ import { GRIDICON_ENTRIES }
┌───────────────────────────────────────────────────────────────────────┐
│  Frozen artifact layer                                                │
│    src/localization_sandbox/gridicon_production_lexicon.json          │
│    lib/tracegrid/vader/gridicon-lexicon.ts   (TypeScript loader)      │
│    - 65 entries across 19 languages                                   │
│    - convergence receipt stored on the .gridicon block                │
└───────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ python3 gridicon_optimizer.py
┌───────────────────────────────────────────────────────────────────────┐
│  Training pipeline (Python sandbox)                                   │
│    src/localization_sandbox/schema.py                                 │
│    src/localization_sandbox/lexcgen_ctg.py                            │
│    src/localization_sandbox/lexcgen_translate.py                      │
│    src/localization_sandbox/input_label_filter.py                     │
│    src/localization_sandbox/stress_test_benchmarks.py                 │
│    src/localization_sandbox/test_vader_runtime.py                     │
│    src/localization_sandbox/perturbation_analysis.py                  │
│    src/localization_sandbox/gridicon_optimizer.py                     │
│    src/localization_sandbox/run_pipeline.py                           │
│    - never invoked at TraceGrid runtime                               │
│    - regenerates the JSON artifact used above                         │
└───────────────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ scheduled cron
┌───────────────────────────────────────────────────────────────────────┐
│  Regeneration surface                                                 │
│    automation/gridicon-weekly.mjs                                     │
│    - runs the Python optimizer                                        │
│    - promotes ONLY the lexicon JSON when nothing else drifted         │
│    - writes a receipt in docs/verification/gridicon-weekly-*.json     │
└───────────────────────────────────────────────────────────────────────┘
```

## 4. The convergence engine (`gridicon_optimizer.py`)

Four phases per iteration; runs until every threshold is met or `--max-iterations` is exhausted.

**Phase A — Evaluate.**  Compute five metrics against the current in-memory lexicon:

- English regression on 22 baseline strings (compare baseline VADER to VADER-with-GRIDICON, count mismatches, record `max |Δ|`).
- Cross-cultural variance per bucket.  Buckets: `neutral_positive`, `neutral_negative`, `polarization`, `deception`, `bias`, `misinformation`, `disinformation`, `threat_or_defense`.  Bucketing excludes English-pinned tokens.  Metric: standard deviation of compound scores when each token is scored inside a fixed frame (`"{token}."`).
- Coverage: fraction of benchmark samples (Austronesian + Afroasiatic/Niger-Congo + Uralic + agglutinative, 36 samples total) whose text substring-contains at least one GRIDICON token in that sample's language.
- Runtime invariants: valence range, booster/diminisher isolation, cross-lingual negation.
- Perturbation OOB: number of compound scores that fall outside `[-1, +1]` under random injection + weight perturbation.

**Phase B — Identify.**  Pin English-overlapping tokens.  Compute per-bucket medians excluding pinned tokens.

**Phase C — Mutate.**  In fixed order:

1. `reconcile_english_conflicts` snaps any English-overlapping GRIDICON token to VADER's own value.  (`propaganda` is the only one today: VADER `-1.0`.)
2. `add_coverage_tokens` picks one token per unmatched benchmark sample and inserts it at valence `0.0`, category `neutral`, role `content`.  Neutral valence keeps it out of every variance bucket so it lifts coverage without polluting σ.
3. `collapse_variance_bucket` sets every non-pinned entry in the worst bucket to that bucket's median valence, clamped to `[-4.0, +4.0]`.  If no single bucket dominates, iterate all violating buckets in sorted order.

**Phase D — Converge or continue.**  All of these must be true, simultaneously, in a single iteration, for the loop to terminate:

- `english_regression_count == 0`
- `runtime_failures == 0` and `runtime_exceptions == 0`
- `variance_run_max < 0.02` (checked across 5 evaluation runs; scoring is deterministic so run_max == run[0])
- `coverage_rate >= 0.98`
- `perturbation_oob == 0`

On termination the optimizer writes `gridicon_production_lexicon.json` with a `gridicon` block containing `converged_at`, `iterations_used`, `thresholds`, and `final_metrics`.  Any exception in a phase raises `fail_flag` and restores the last-known-good snapshot; the loop continues.

## 5. Framework categories

Category emerges from the source's own label, not from post-hoc invention.  The audit's label-to-category mapping lives in `run_pipeline.py`:

| Source concept | Framework category |
| --- | --- |
| reliable, high factual reporting, least biased | `neutral` |
| partisan, extreme left/right, far-left/right, right conspiracy-pseudoscience with alignment | `polarization` |
| fake, hoax, false, satire, junksci, clickbait | `deception` |
| left-center, right-center, mixed factual reporting | `bias` |
| unreliable, rumour, unverified | `misinformation` |
| conspiracy, pseudoscience, state-controlled, propaganda | `disinformation` |
| threat lexicon hits, defense vocabulary, insurgency, retaliation | `threat_or_defense` |

The scorer surfaces the category with the highest weighted score across activated tokens; ties resolve deterministically by the framework category order.  If no bucket beats the neutral threshold, the scorer returns `neutral`.

## 6. Language coverage

The 19 covered languages, by ISO 639-3:

- **Austronesian** — jav, sun, ban, ind, min, ace, bug
- **Afroasiatic + Niger-Congo** — hau, swa, yor, amh, wol, ibo
- **Uralic + agglutinative** — sme, fin, est, mhr, tur, kal

Plus **eng** (English) which is served entirely by VADER; GRIDICON attaches to English quotations for shape consistency but the compound is identical to vanilla VADER.

**Why these.**  The audit surveyed public multi-lingual corpora and selected three culturally distinct families to stress-test the scorer's assumptions.  Every language in each family had to satisfy: (a) enough seed entries to form a meaningful variance bucket, (b) reasonable public benchmark availability, (c) no dependency on machine translation.

**Adding a new language.**  Fork the sandbox at `src/localization_sandbox/` (not any governed file).  Add seed entries to `baseline_seed.txt`.  Add benchmark samples under `benchmarks/`.  Rerun the optimizer.  If convergence passes and no governed file outside `AUTO_PROMOTABLE_PATHS` drifted, the weekly automation will promote the new lexicon on its next run.  Otherwise it will refuse and record a `boundary_violation`.  Structural changes (new bucket, new framework category, new baseline concept) are owner-approval changes and travel through the manual PR path.

## 7. Cross-cultural variance methodology

The σ < 0.02 target is small on purpose.  Its function is not to prove cultural sameness — it is to prove that TraceGrid's compound score for a semantically-equivalent claim does not accidentally shift by more than a rounding error when the claim is expressed in a different covered language.

Measurement:

```
for bucket in ('neutral_positive', 'neutral_negative', 'polarization',
               'deception', 'bias', 'misinformation', 'disinformation',
               'threat_or_defense'):
    tokens = [entry.token for entry in lex
              if bucket_key(entry) == bucket
              and entry.token.lower() not in english_pinned]
    scores = [vader.polarity_scores(f"{token}.")['compound'] for token in tokens]
    sigma[bucket] = statistics.stdev(scores)
```

Because scoring is deterministic, the σ is identical across the 5 evaluation runs the threshold spec calls for.  The `variance_ceiling_runs` parameter still exists in `StressConfig` so a future non-deterministic scoring path (translation cache, upstream VADER change, quantised valence rounding) can be caught immediately.

## 8. English regression guarantee

The convergence engine treats English as pinned.  When it finds a GRIDICON token that overlaps VADER's own English lexicon (today, just `propaganda`), it forces that token's GRIDICON valence to VADER's value (`-1.0`) and excludes it from every variance bucket.  Because the shared lexicon merge in `lib/tracegrid/vader/score.ts` `registerLexiconEntries` is set-semantics (`Map.set(key, value)`), pinning to VADER's value means English scoring is bit-identical before and after the merge.

The invariant is asserted at three layers:

- `english_regression == 0` in every convergence receipt.
- `english_regression_certified: true` on every `gridicon` block emitted by `attachGridiconToHandoff`.
- `tests/tracegrid-gridicon-score.test.ts` asserts every English validation string stays within `[-1, +1]` and finite after the merge.

## 9. Governance lock — engineering view

`tests/tracegrid-gridicon-lock.test.ts` computes SHA-256 over nine files and compares to frozen constants.  Any drift fails the test.  CI blocks the merge.  There is no override path except owner-approved manual hash bump in the same commit, plus one narrow exception described in §10.

The nine locked files:

1. `src/localization_sandbox/gridicon_production_lexicon.json`
2. `lib/tracegrid/vader/gridicon-lexicon.ts`
3. `lib/tracegrid/vader/gridicon-score.ts`
4. `lib/tracegrid/vader/gridicon-handoff.ts`
5. `lib/tracegrid/vader/gridicon-deliverables.ts`
6. `components/tracegrid/GridiconBadge.tsx`
7. `automation/gridicon-weekly.mjs`
8. `docs/governance/gridicon-lock.md`
9. `tests/tracegrid-gridicon-behavior.test.ts`

Any file outside this set is not GRIDICON-critical and may be modified through the standard TraceGrid workflow.

## 10. The weekly-automation exception

`automation/gridicon-weekly.mjs` is the one and only path that may bump a governed hash without human approval.  Its bounds are enforced in code:

- `AUTO_PROMOTABLE_PATHS = ['src/localization_sandbox/gridicon_production_lexicon.json']`.  This constant is the entire universe of files the script is allowed to auto-promote.
- On every run, the script hashes every file in `GOVERNED_PATHS` before and after invoking the Python optimizer.
- If any file in `GOVERNED_PATHS \ AUTO_PROMOTABLE_PATHS` drifted, the script logs `BOUNDARY VIOLATION`, refuses to promote anything, exits non-zero, and records `boundary_violation: true` in the receipt.
- If only the lexicon JSON drifted and convergence returned `0`, the script updates `tests/tracegrid-gridicon-lock.test.ts` in place with the new lexicon hash and records the promotion in the receipt.

The receipt is always written to `docs/verification/gridicon-weekly-YYYY-MM-DD.json` and includes the before/after hashes for every governed file, both change sets separately, the promotion decision, the boundary-violation flag, the exit code, and the tail of the optimizer's stdout/stderr.  Receipts are part of the audit trail; removing one requires owner approval.

## 11. Testing strategy

Three suites live at `tests/tracegrid-gridicon-*.test.ts`.  All must pass on every merge that touches `main`.

- `tracegrid-gridicon-lock.test.ts` — the SHA-256 hash enforcer for the nine governed files, plus an assertion that the governance doc lists every governed path.  Runs in ~50 ms.  Blocks CI on any governed-file drift.
- `tracegrid-gridicon-score.test.ts` — runtime coverage: English scoring stays sane, scorer classifies covered-language quotations, empty and unsupported-language inputs return the correct `valid: false` shape, handoff enricher never mutates its input and always attaches the boundary notice, convergence-receipt constants match the shipped thresholds.
- `tracegrid-gridicon-behavior.test.ts` — governance and behavioural assertions: agent capability text carries the GRIDICON rules for a6/a9/a10/a11/a12, deliverables guard rejects every violation shape (missing paired quotation, paraphrased boundary, private channel, out-of-bounds compound, framework_category as heading, framework_category as bare verdict), badge references `{boundary_notice}` verbatim without red/green colouring, weekly automation exposes `AUTO_PROMOTABLE_PATHS` limited to the lexicon JSON, lock doc lists every governed file, other governance docs surface GRIDICON language.

`npm run test:gridicon` runs all three in under a second.  `npm run test:gridicon-lock` runs only the hash test, ~50 ms.

## 12. Integration patterns (for downstream code)

Do use:

```typescript
import { attachGridiconToHandoff } from '@/lib/tracegrid/vader/gridicon-handoff';

const enriched = attachGridiconToHandoff({
  agentId: 'a6',
  quotation: 'Kabar palsu itu sangat berbahaya bagi masyarakat.',
  quotationLanguage: 'ind',
  // ...other handoff fields
});
// enriched.gridicon is either undefined (empty/unsupported) or a fully populated block.
```

```tsx
import { GridiconBadge } from '@/components/tracegrid/GridiconBadge';

<GridiconBadge gridicon={handoffRecord.gridicon} />
```

```typescript
import { assertGridiconOnEvidence, assertGridiconInReport } from '@/lib/tracegrid/vader/gridicon-deliverables';

for (const record of evidenceRecords) assertGridiconOnEvidence(record);
assertGridiconInReport(formattedReport, evidenceRecords);
```

Do not:

- Reimplement `scoreWithGridicon` in another module.
- Read `GRIDICON_ENTRIES` and score tokens by hand instead of calling the enricher.
- Render `framework_category` in a headline typography or a coloured chip.
- Aggregate `compound` across records into a single "mission sentiment".
- Show a GRIDICON block for a source whose `sourceCategory` is one of the private channels.

## 13. Explicit non-goals

- GRIDICON does not perform machine translation.  Non-English quotations must arrive already validated in their native language.
- GRIDICON does not do fact-checking, evidence weighting, or source-reliability scoring.  Those belong to a6.
- GRIDICON does not do speaker attribution, coordination detection, or bot-network inference.  Those belong to a12 combined with local reasoning (a9) and technical analysis (a10).
- GRIDICON does not produce mission-level rollups.  A dashboard may show *count of quotations scored* and *distribution of framework categories* as informational counters, but not an average compound score or a "mission risk" derived from GRIDICON.
- GRIDICON does not classify private channels, uncovered languages, or empty text.  Missing measurement is the correct output in all three cases.
- GRIDICON is not a tunable knob.  Its thresholds are frozen at convergence.

## 14. How to change GRIDICON (approved workflow)

1. Determine whether the change is in `AUTO_PROMOTABLE_PATHS`.  If yes, the weekly automation will handle it on its next scheduled run; you do not need to do anything.
2. If the change touches any other governed file:
   a. Open a branch off `main` with the change plus the corresponding SHA-256 bump in `tests/tracegrid-gridicon-lock.test.ts` in the same commit.
   b. Include a fresh convergence receipt from `python3 src/localization_sandbox/gridicon_optimizer.py` in the PR body.
   c. Wait for the repository owner's explicit written approval.  Prior approvals never carry over.
3. If the change adds a new caller of `attachGridiconToHandoff` or a new placement of `<GridiconBadge>`, no governed file changes; use the standard TraceGrid workflow.  Add tests that assert the boundary rules still hold in the new call site.
4. If the change proposes a new bucket, a new framework category, or a new baseline concept, this is a schema change.  The sandbox schema and the runtime scorer must move together, the lexicon must be regenerated, and every downstream consumer (a11, a12, UI badge) must be updated in the same PR.  Owner approval is required.

## 15. File map

```
src/localization_sandbox/
    schema.py                          — sandbox schema (CulturalMarker, ContextualVariance,
                                          BilingualAlignment, LexiconEntry, CulturalLexicon)
    lexcgen_ctg.py                     — LexC-Gen controlled-text-generation prompt builder
    lexcgen_translate.py               — GATITOS-style bilingual translation utility
    input_label_filter.py              — intent-match and concept-conflict filter
    stress_test_benchmarks.py          — ingestion of the three benchmark families
    test_vader_runtime.py              — cross-lingual VADER runtime invariants
    perturbation_analysis.py           — permutation testing engine
    gridicon_optimizer.py              — the convergence loop
    run_pipeline.py                    — end-to-end sandbox pipeline (Python)
    lexicons/
        baseline_seed.txt              — seed lexicon fed to the pipeline
        cultural_additions.txt         — generated tab-separated dictionary
        extended_schema.json           — generated JSON dump of the extended schema
    benchmarks/                        — three culturally distinct sample sets
    reports/                           — convergence log, runtime report, perturbation report
    gridicon_production_lexicon.json   — GOVERNED  frozen convergence artifact
    VADER_STRESS_TEST_REPORT.md        — generated Markdown convergence report

lib/tracegrid/vader/
    score.ts                           — TypeScript VADER port (with registerLexiconEntries)
    quotation.ts                       — scoreValidatedQuotation (VADER-only entry point)
    gridicon-lexicon.ts                — GOVERNED  loads gridicon_production_lexicon.json
    gridicon-score.ts                  — GOVERNED  scoreWithGridicon + framework classifier
    gridicon-handoff.ts                — GOVERNED  attachGridiconToHandoff + boundary notice
    gridicon-deliverables.ts           — GOVERNED  a11 QA/QC guard for GRIDICON in deliverables

components/tracegrid/
    GridiconBadge.tsx                  — GOVERNED  read-only UI badge

automation/
    gridicon-weekly.mjs                — GOVERNED  weekly convergence + auto-promotion

docs/
    gridicon-developers.md             — this file (informational only)
    governance/
        gridicon-lock.md               — GOVERNED  the hard governance lock document
    verification/
        gridicon-weekly-*.json         — automation-produced receipts (append-only audit trail)

tests/
    tracegrid-gridicon-lock.test.ts    — SHA-256 hash enforcement on the nine governed files
    tracegrid-gridicon-score.test.ts   — runtime behaviour of the scorer and enricher
    tracegrid-gridicon-behavior.test.ts — GOVERNED  behavioural assertions on contracts, guards,
                                          badge, weekly automation, and governance docs
```

## 16. Where to look when something breaks

| Symptom | First stop |
| --- | --- |
| `npm run test:gridicon-lock` fails with hash drift | `tests/tracegrid-gridicon-lock.test.ts`; identify the drifted file; if it is legitimate, bump the hash in the same commit and get owner approval. |
| `npm run test:gridicon-score` fails on English scoring | `lib/tracegrid/vader/gridicon-lexicon.ts`, `lib/tracegrid/vader/score.ts`; a token likely collided with VADER's English lexicon and was not pinned. |
| `npm run test:gridicon-behavior` fails on governance text | `docs/governance/agent-execution/v1/source-conduit.md`, `docs/governance/mission-conductor/v2/mission_conductor_system_prompt.md`, `docs/combatant-media-standing-instructions.md`, or `lib/tracegrid/agent-contracts.ts`; a GRIDICON passage was removed or paraphrased. |
| Weekly automation exits non-zero with `boundary_violation` | Someone edited a governed file outside `AUTO_PROMOTABLE_PATHS`.  Check the receipt for the offending path and the before/after hash. |
| a11 rejects an evidence record | `lib/tracegrid/vader/gridicon-deliverables.ts`; the record is missing a paired quotation, uses a private-channel source, has a paraphrased boundary notice, or has an out-of-bounds compound. |
| UI shows the badge but no boundary notice | The badge is not destructuring `boundary_notice` from the block; the governed hash of the badge is out of date. |
| Convergence engine oscillates | Check whether reconciliation is fighting bucket collapse.  English overlaps must be pinned before the variance bucket is measured. |

---

If you are about to change GRIDICON, re-read `docs/governance/gridicon-lock.md` first.  This document is a map; the lock is the terrain.
