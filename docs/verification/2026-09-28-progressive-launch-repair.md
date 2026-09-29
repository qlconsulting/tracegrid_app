# Mission launch, conversational intake and progress verification

Verified against the recovered workspace on 2026-09-29 UTC. The implementation survived the latest sandbox restart; these are fresh results, not the lost earlier commit's results. Retained owner approval is documented in `docs/proposals/2026-09-28-qualified-mission-launch.md`.

## Diagnosis and repair

The earlier review schema failure blocked the unchanged AI method even when cue previews showed sufficient context. Ordinary sufficient intake now uses a distinct, server-recomputed `grounded-intake/2` receipt; an unchanged accepted optimization reuses its exact owner-bound reviewed prompt and qualification. Recorded AI failures remain and still block their unchanged methods.

Read-only diagnosis at 2026-09-28T23:57:27.134Z, journal revision 1136, found a completed five-cue preview followed by qualification `3429b0a8-3e44-40c9-babe-1a6b04a02ed0` at 23:52:52.594Z: one cue, no recognized objective, ready false. The initial deterministic implementation had discarded saved source interpretation. The current server looks up the owner's current-contract source review and revalidates its quotes, source identity, scope and human cue clears. It accepts research questions as human goals. A generated objective can be explicitly adopted beside Run Mission. The full unsaved input for that historical request was not retained; its null objective alone does not distinguish absent adoption from unrecognized wording.

Chat accepts short questions while source review is running. Its conversational response contract can omit unknown qualification fields; malformed supplied values, unknown keys and incomplete context accounting still fail. Provisional quoted suggestions fill early; final review refines system-owned fields while preserving human edits and clears. Generated field headings and adoption boilerplate are removed; source text and manual wording are retained.

Preparation progress is immediate and follows saved workflow stages. New missions use complete own-agent learning checks before plan approval. A durable broad Conductor review runs once per approved plan alongside agent preparation. Failures pause execution for explicit retry; cancellation, expiry, ownership and plan binding fence results. External dispatch retains the matching completed broad-review gate, task-specific failure checks, Conductor oversight and existing permissions. Earlier workflows retain their existing learning policy.

## Current verification

- **250/250 tests passed**, zero failures, cancelled or skipped; final run 24,520.65 ms. Includes all eight governance locks, new qualification/source-adoption/learning cases, refinement, complete context, native intake/recovery, mission submission, planning, learning, GRIDICON scoring, cancellation, session isolation and OAuth callback regressions.
- **28/28 actual-component browser scenarios passed** at 1440 and 390 px: eight new launch/progressive-chat/source-adoption scenarios, eight existing intake/refinement/plan-chat scenarios, and twelve prompt-feedback scenarios.
- New browser cases verify one mission start, saved preparation stages through plan review, no repeated intake generation for accepted optimization, source-cue adoption, chat completing while source review is held, retained late edits and cleared keywords, no browser errors/overflow, no plan acceptance and zero collection calls.
- Lint passed for 25 changed implementation/test files. Whitespace checks passed.
- Approved source hashes, shared CODEOWNERS/CI fingerprints and approval ledgers are updated together. The optimizer formula, runtime fingerprint and formula proof files remain unchanged.

Browser and workflow tests use controlled model responses and isolated journals with the real application components/services. This work did not start an authenticated production mission, make paid model probes, dispatch provider tasks, delete learning failures, or replay uncertain work. No full TypeScript/build result is claimed: measured sandbox usage was approximately 3.43 GB of the 4 GB limit, with prior full-typecheck heap failures already documented.

## Delivery

Changes are available in Preview and saved with this repair commit. **Not published**: the last verified public release remains version 135. Existing GRIDICON behavior is retained and tested; separately requested GRIDLOC/GRIDLOCK source is still absent from managed delivery and is not represented as implemented. Remote GitHub required-review/check enforcement remains unverified.
