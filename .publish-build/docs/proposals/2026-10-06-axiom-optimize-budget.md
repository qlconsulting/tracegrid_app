# Axiom Forge optimize: give the prompt generator its 6,000-character budget (exact change for owner approval)

Patch: `docs/proposals/2026-10-06-axiom-optimize-budget.patch`
Patch SHA-256: `4b1d619a2f92b5cdfbf42a488d4f9a2dae8a2f2662217b125263d9b2195b42cd`
Base: `d5605ae` (none of the four files changed since `3a8dc60`, where it was written). `git apply --check` passes, and applying it to a clean export of `d5605ae` reproduces the tested files byte for byte. Nothing here is applied. `docs/proposals/2026-10-06-axiom-ab-us-term.md` is a separate package that applies on top of this one.

## Why Axiom Forge optimize failed

- The message comes from `missionWithGeneratedPrompt` in `lib/tracegrid/intake/refinement.ts`. The generated master replaces the Mission Description, whose schema allows 6,000 characters, so a longer master is rejected whole and the intake is left as it was.
- The master is written by `generateAxiomPrompt` (`lib/tracegrid/intake/axiom.ts`) through `generateAi` in `axiom-forge/app/api/ai/generation.ts`: one call to the newest Teable GPT, temperature 0.25, 4,500 output tokens. Its only length guidance was "The master is 20 to 6,000 characters." The 4,500-token cap allows roughly 18,000 characters, so it cannot keep the master under 6,000.
- Since `efacabc` that model is `gpt-6.1-sol`, which treats 6,000 as a target and overshoots it. Quintin's blocked run at 07:13 returned a 6,727-character master; his two runs on 2026-10-03 returned 5,487 and 5,675.

Direct reruns on his saved draft (read-only from the journal, no writes, same prompt and context):

| Model | Prompt | Master lengths (characters) | Fit |
| --- | --- | --- | --- |
| `gpt-6.1-sol` | current | 6,897, 6,488, 6,671 | 0 of 3 |
| `gpt-5.6-terra` | current | 3,738, 3,563, 3,939 | 3 of 3 |
| `gpt-6.1-sol` | this patch | 4,483, 4,527, 4,504, 4,784 | 4 of 4 |
| `gpt-5.6-terra` | this patch | 3,477, 3,662 | 2 of 2 |
| `gpt-6.1-sol`, dense intake with 25 written requirements | current | 7,477, 7,065 | 0 of 2 |
| `gpt-6.1-sol`, same dense intake | this patch | 5,087, 5,448, 5,430, 5,322, 5,672 | 5 of 5 |

## What the patch changes

- `axiom-forge/app/api/ai/generation.ts` (prompt mode only): the instruction now states the hard 6,000-character limit with a 3,500-character target, keeps the room above the target for user requirements, says a longer master is rejected and never trimmed, lists what the master states once (objective; Who, What, When, Where and Why cues with unknowns labeled; every user selection in scope; constraints and exclusions; use of the supplemental reference; deliverable and its section names), and sends collection and verification steps to the task and acceptance checks to the rubric. The standalone Axiom Forge route shares this text, as it shared the old 6,000 limit.
- Unchanged: the 6,000-character rejection and its message, the model and provider, the 4,500-token limit, the 170-second deadline, `axiom.ts`, the formula `axiom-forge-optimize/5` and its execution brief, the intake gates, and every proof test.
- `tests/tracegrid-axiom-prompt-budget.test.ts` (new): the instruction is sent in prompt mode only; a 6,727-character master is returned untrimmed and rejected with the same message; exactly 6,000 characters is kept whole; and an optimize run with an over-long master ends blocked, proposes nothing and leaves the mission unchanged.
- Ledger entry at the top of the approval ledger in `docs/governance/axiom-forge-optimize-lock.md`, and that document's SHA-256 in `tests/tracegrid-axiom-optimize-lock.test.ts`.

## Integrity

- Nothing is truncated or condensed after generation. A master that still exceeds 6,000 characters fails with the same message and the intake is retained.
- On his draft every fixed run kept the objective, all five cues, the 21 selected channels, the analytical features, the reference handling, the unknown conflict and the Briefing sections. The fixed runs also carried the Who and When cues, which no current-prompt run did. On the dense intake every run kept all 25 requirements.
- The task and rubric reach execution inside the complete intake context, so procedure moved there stays in the run.
- The sentence "separating corroborated developments from unverified claims and conflicting reports" was written by the intake chat, and the generator never receives it, before or after this patch. Fixed runs put it in the task or rubric.

## Options considered

| Option | Integrity | Verdict |
| --- | --- | --- |
| Budget and routing in the generator instruction (this patch) | Nothing trimmed, required elements named, overflow still fails clearly | Recommended |
| Second "condense" call when over 6,000 | Free-text preservation can only be checked heuristically; adds 45 to 60 s to a 60 to 80 s call inside 170 s | Not now |
| Structured master with per-section limits, assembled by code | High and checkable, but changes the shared generator contract | Later, if dense intakes still overflow |
| Pin the generator to `gpt-5.6-terra` | Fits, but reverses the approved newest-GPT model policy, and its masters left out sections more often | No |
| Raise the 6,000 description limit | Widens the Mission schema, editable field and downstream budgets | No |
| Trim or condense the master in code | Silently drops content | Rejected |

## Lock status

- No hash-locked source file changes. `generation.ts`, `axiom.ts` and `refinement.ts` are not governed by any lock, and the formula's files are untouched.
- The change alters the output of the Axiom Forge optimize interaction and the generator's instruction text. Neither standing approval covers that (both exclude the Axiom Forge formula and its output and agent instruction text), so it needs Quintin's approval of this exact patch.
- The only governed file the patch edits is `docs/governance/axiom-forge-optimize-lock.md` (new ledger entry), with its SHA-256 in `tests/tracegrid-axiom-optimize-lock.test.ts`. No other lock is affected. The entry says it awaits his approval; on approval, that sentence should record his selection and this patch's SHA-256, and the document hash should be recomputed in the same commit.

## Hashes (temp copy at `d5605ae`, computed the way the lock tests do)

The runtime fingerprint does not change. It hashes the formula version, the agentic loop, the directive, the brief limit and the formula's deterministic output for its eight fixture missions; `generation.ts` is not part of that output. The generator's instruction text changes, and the master and the task and rubric are model text that no fingerprint covers, which is why this needs his exact approval.

| File or fingerprint | Old | New |
| --- | --- | --- |
| `axiom-forge/app/api/ai/generation.ts` (not governed) | `b2f86fa5742dcae7db61e9e157d2b5851ab898ac5e8c3301986775a97ffb1a6b` | `c4636a8f4de4f02cdfcfe85ee15e95ef998e50690b52673b96313d37e0d7f0c7` |
| `docs/governance/axiom-forge-optimize-lock.md` | `d0d505c84632677c262af76297dcfe992b023089a29738a202150093621b3864` | `2f2062ae3d11d3833bb0d7ad190be91d029338992e4075e2035076034a86437f` |
| `tests/tracegrid-axiom-optimize-lock.test.ts` (holds the hashes) | `eadc4c4464df76c4ed314bb818e0dd90f28d2ad34222188a3e3881bf47d13a21` | `a1db8a29bd7cef18b2e9c2a4bee2a4752eaec62f9d7ed4f2624faaf0d167dcb9` |
| `tests/tracegrid-axiom-prompt-budget.test.ts` (new, not governed) | none | `8c8b14ac294e070ce7a090005f72e343d83d9314c9b0589cf6b1e89221c6a1eb` |
| `lib/tracegrid/intake/mission-optimize.ts` | `b28214fffd8c6d754c5370e237e4616e7312bea27f8783dc344b78a01d2fc742` | unchanged |
| Runtime fingerprint `OPTIMIZATION_FINGERPRINT` (recomputed) | `a922c65dc360b19d856422b83c4caa79c73c817297086ce0f8435be76abf680e` | unchanged |
| `.cursor/rules/owner-governance-locks.mdc` | `3d748320895b9b88950e943d67f1e789762facb7d253d21ac482405af8aef3ea` | unchanged |

## Results on the temp copy (`d5605ae` with this patch)

| Test | Result |
| --- | --- |
| `tracegrid-axiom-optimize-lock` (hashes, ledger, fingerprint) | 7 of 7 pass |
| The other 8 lock tests (command tool authority, intake gates, GRIDICON, intake context, mission tool containment, intake ingestion, mission specification, split operations) | all pass (3, 3, 2, 3, 5, 4, 2 and 10 tests) |
| `tracegrid-axiom-prompt-budget` (new) | 3 of 3 pass; the instruction test fails without the patch |
| `tracegrid-mission-optimize` (unit proof) | 8 of 8 pass |
| `tracegrid-mission-optimize-ab` (250,000 per arm) | Fails exactly as at HEAD: 8,140 arm-B briefs name a U.S. tool. Package B fixes it. |
| `tracegrid-mission-optimize-million` (1,000,000 missions) | No invariant failures, but fails one aggregate check (optimized lost sources 0.3080 against baseline 0.2997). A clean export of `d5605ae` fails it with the same numbers, so it predates this patch. |

This patch touches no module the optimize proofs import, so their results are identical with or without it.
## Results on the temp copy (`d5605ae` with this patch)

| Test | Result |
| --- | --- |
| `tracegrid-axiom-optimize-lock` (hashes, ledger, fingerprint) | 7 of 7 pass |
| The other 8 lock tests (command tool authority, intake gates, GRIDICON, intake context, mission tool containment, intake ingestion, mission specification, split operations) | all pass (3, 3, 2, 3, 5, 4, 2 and 10 tests) |
| `tracegrid-axiom-prompt-budget` (new) | 3 of 3 pass; the instruction test fails without the patch |
| `tracegrid-mission-optimize` (unit proof) | 8 of 8 pass |
| `tracegrid-mission-optimize-ab` (250,000 per arm) | Fails exactly as at HEAD: 8,140 arm-B briefs name a U.S. tool. Package B fixes it. |
| `tracegrid-mission-optimize-million` (1,000,000 missions) | No invariant failures, but fails one aggregate check (optimized lost sources 0.3080 against baseline 0.2997). A clean export of `d5605ae` fails it with the same numbers, so it predates this patch. |

This patch touches no module the optimize proofs import, so their results are identical with or without it.