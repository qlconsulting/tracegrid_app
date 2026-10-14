# Source-review evidence display repair — 2026-10-14

The reported panel displayed “5 / 5 descriptors found” and “Quoted cues: 0 / 5” together. These were different results:

- `review.count` represented source descriptors retained by source grounding.
- `review.analysis.findings` represented the separately proposed and validated expertise findings. These may be empty or rejected even when source descriptors survive. Expertise findings also accept a request origin, so they are not a source-only count.
- Source descriptor validation checks whether its supporting quote occurs in the source. Expertise finding validation additionally requires the finding's value to occur within its quote. Source fallback completion can also add descriptors after expertise analysis.
- The old UI attributed every withheld expertise status to a missing second passage. The status does not encode that specific cause; domain quotation, alignment and contradiction checks also affect it.

A regression using the actual `groundSourceReview` function reproduces five retained source descriptors with zero expertise findings and withheld expertise. The original screenshot's saved provider response was not available; no claim is made about which optional/proposed finding caused that particular zero.

## Changed behavior

`SourceReviewEvidence` now presents one source count: **descriptors with source excerpts**. A read-only helper derives it from the five displayed descriptors, rechecks their quotes against the current extracted body using the existing case/whitespace-normalized quote matcher, and checks the existing source identity. It ignores saved numeric counts and the expertise finding count. Stale or absent source reviews do not render. Saved descriptors whose excerpts cannot be matched are excluded and explicitly identified.

An expandable list shows Who, What, When, Where and Why, each source-derived reading and its supporting excerpt, or an explicit missing/excluded state. A matching excerpt establishes textual provenance, not truth, independent corroboration, or the correctness of every interpretation. Partial-source coverage notices remain explicit. Human form values are identified as separate from this original source reading.

Expertise remains a separate recorded status. Withheld expertise is not promoted from source cues, supported expertise is not downgraded from the source count, and legacy reviews without expertise analysis are identified as such. The display no longer claims a specific failure reason that the saved status does not provide.

All governed extraction, source prefill, expertise analysis, readiness, source contracts, human locks, mission approval gates and protected implementation files remain byte-identical. No source or provider call, database mutation, schema change, commit, push or deployment was made for this repair.

## Verification

- **45/45 focused tests pass**, including 11 new discrepancy/provenance regressions and the existing source-review contract, prefill, ingestion analysis, ingestion grounding and intake-gate lock tests.
- **14/14 browser scenarios pass**, using the actual `GroundedRequest` component in isolated Chromium at 1440px and 390px. Checks cover five cues with withheld expertise, partial/no cues, unmatched excerpts, legacy missing analysis, supported expertise and stale review removal. Every displayed quote matches the fixture body. No network calls, runtime errors, intake mutations or horizontal overflow occurred in these browser scenarios.
- ESLint passes for the changed TypeScript/TSX files; `git diff --check` passes.
- Expanded verification: **50/52 checks pass**. The two failures are existing documentation checks for `teable.md` references to `docs/governance/intake-context-lock.md` and `docs/governance/intake-ingestion-lock.md`. Both fail on unchanged baseline `76b35aa`; governed code hashes and native-intake approval fingerprint pass.
- The existing full-intake recovery browser harness is blocked before execution by `node:crypto` in `lib/tracegrid/conductor/gap-refinements.ts`. The original harness and original `GroundedRequest` from baseline `76b35aa` reproduce the same bundling failure. Its source-review text assertion has been updated for the new label, but no full-harness pass is claimed.

The baseline documentation and bundling blockers are tracked separately as task #83. Broader intake verification remains incomplete until they are resolved. No publishing build command was run.

### Commands and evidence

```sh
NODE_OPTIONS=--max-old-space-size=768 node --conditions=react-server --import tsx --test --test-concurrency=1 tests/tracegrid-source-review-evidence.test.ts tests/tracegrid-source-review-contract.test.ts tests/tracegrid-intake-prefill.test.ts tests/tracegrid-ingestion-analysis.test.ts tests/tracegrid-ingestion-grounding.test.ts tests/tracegrid-intake-gates-lock.test.ts
NODE_OPTIONS=--max-old-space-size=768 node --conditions=react-server tests/tracegrid-source-review-evidence.browser.cjs
pnpm exec eslint components/tracegrid/GroundedRequest.tsx components/tracegrid/intake/SourceReviewEvidence.tsx lib/tracegrid/intake/source-review-evidence.ts tests/source-review-evidence-fixtures.ts tests/tracegrid-source-review-evidence.test.ts
```

Evidence under `/home/agent/workspace/outputs/`:

- `source-review-focused-tests.log`
- `source-review-regressions.log`
- `source-review-browser.log`
- `source-review-lint.log`
- `source-review-evidence-1440.png` and `source-review-evidence-390.png`
- `source-review-governance-baseline.log`
- `source-review-existing-browser.log` and `source-review-browser-baseline.log`

The changes remain in the working copy under the owner's commit/synchronization/deployment freeze.
