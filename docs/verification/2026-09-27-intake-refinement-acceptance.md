# Intake prompt placement, completeness and explicit refinement acceptance

## Delivered behavior

- Generate AxiomForge prompt replaces the editable Mission Description with its generated master prompt, bounded to 6,000 characters. The original request remains available for grounding and is included in the prepared receipt. Generated phrasing cannot manufacture human evidence or extra completeness cues.
- Completeness combines reviewed source context, current human text, explicit typed targets and selected collection channels. People, organizations and social profile targets can supply Who; topics supply What; places or selected channels supply Where. Multiple platforms count as one cue. Literal relative timing supplies When without inventing date filters. Human cue clears and the coherent-objective / three-of-five gate remain enforced.
- Axiom Forge Optimize stages a Current/Proposed comparison. Preparing or discarding a proposal does not change the active intake. Accept changes validates the exact candidate against the completed owner-scoped operation, then applies the editable intake and the existing supplementary execution brief. Edits made during preparation or acceptance are retained; stale proposals cannot be accepted. Later human edits invalidate optimization acceptance.
- Acceptance does not launch a mission, accept a collection plan, grant a tool or collect evidence. Native mission start and plan-only execution validate accepted optimization before the server rebuilds the brief.
- Historical uncertain preparations remain attached to their original operation across contract revisions. A version change does not authorize a replay.

## Governance and managed delivery

The owner's 2026-09-27 request is recorded in the intake and optimization governance documents. The affected intake hashes and acceptance-wiring assertion were updated. The `axiom-forge-optimize/2` formula source, its unit/proof test sources and runtime fingerprint remain unchanged. All six governance locks pass, including the incoming split-operation and mission-tool-containment locks.

Sandbox restarts and concurrent managed delivery replaced intermediate uncommitted work and a local recovery checkpoint. The implementation was restored from the recorded changes; only demonstrated exact reversions were restored. The current repository includes managed merge commit `6dde305` (PR #70). A subsequent concrete 814-file managed export delivered account-only conductor/protocol separation, direct-provider refinements and corresponding tests. Those changes were preserved. Sixteen unchanged legacy files absent from that export were removed to match the delivery; new refinement files and the local archive ignore configuration were retained. No source was pushed manually or transferred through another connection. This does not independently establish any later remote PR status.

## Final verification

The final integrated source passed:

- **467 tests across 56 files**, including all six governance locks. The suite covers runtime, intake and source grounding, ownership, exact receipts, explicit acceptance, source privacy, session isolation, native OAuth callbacks, cancellation, plan review, direct providers and removal of the retired external receiver/worker. The earlier 480-test result preceded the subsequent managed delivery and is not the final test inventory.
- **Six actual-component Chromium scenario groups** at widths 1440 and 390. They use the real intake and plan services/handlers with controlled model outputs and isolated journal data. Checks cover typed-target/channel completeness, generated text in Mission Description, automatic chat fill, later human edits and clears, before/after review, discard, stale proposal refusal, exact server acceptance, post-acceptance edits, save/new-mission state, saved plan revision and separate plan acceptance.
- **1,000 bounded cases** in the unchanged optimizer proof harness. This is not a million-case run or evidence of live-world quality improvement.
- Scoped lint on **67 source/test files**, run in small memory-bounded batches; final whitespace check.
- Desktop/mobile comparison screenshots inspected. Browser fixtures do not start a production mission or call live model/provider endpoints.

A full TypeScript check completed with a 768 MB heap budget and reported **19 existing diagnostics** in GRIDICON display/scoring, governed suggestion/prefill typing and an older mission gauge. No new refinement schema, helper, service, store or component diagnostics were reported. The project is not type-clean. An earlier 384 MB attempt exhausted its process heap; it is not a successful check.

Final temporary evidence (disposable): `/tmp/refinement-integrated-regressions.log`, `/tmp/refinement-integrated-browser.log`, `/tmp/refinement-integrated-lint.log`, `/tmp/refinement-integrated-types.log`, `/tmp/refinement-formula-proof.log`, and `/tmp/tracegrid-refinement-review-{390,1440}.png`.

## Release limits

Saved for Preview only. No publication, production mission execution, provider connection, credential rotation, mail sending or production learning write was performed. The browser tests use controlled generation; live model phrasing and authenticated production end-to-end execution were not claimed.
