# Agent-definition time limit (exact change for owner approval)

Patch: `docs/proposals/2026-10-06-definition-timeout.patch`
Patch SHA-256: `f32dfc97c6af80a2d9e2785ba649d167073ab8cd6cf4731696c8005ed822c557`
Base: `a49e024`. `git apply --check` passes on that HEAD. Nothing here is applied.

## Why

On `gpt-6.1-sol` the specify stage took 51 seconds. Agent definitions run under `DEFINITION_TIMEOUT_MS` = 50 s, although the step command they run in has 110 seconds. With `a49e024` the step's abort signal already allows min(100 s, deadline − 8 s), so the 50 s definition limit is now the binding cut-off.

## What the patch changes

| Limit | Path | Command deadline (unchanged) | Old | New |
| --- | --- | --- | --- | --- |
| `DEFINITION_TIMEOUT_MS` (`definition-method.ts`) | specify stage (`interactive.ts`, via `clients.artifacts`) and owner-selected specification (`clients.manualArtifacts`) | 110 s step (`store.ts`) / 110 s specification (`specification-store.ts`) | 50 s | 100 s |
| Owner-selected specification abort signal (`specification-service.ts` line 18) | `clients.manualArtifacts` | 110 s specification | min(60 s, deadline − 8 s) | min(100 s, deadline − 8 s) |

- Without the second change, an owner-selected specification would still stop at 60 seconds. It is the same kind of 60-second cap that `a49e024` raised in `interactive.ts`, and it sits in a locked file, so it is in this package for the owner to see.
- The method-revision text in `definition-method.ts` that states the limit ("a 50-second total deadline") now says 100 seconds. It is used only for reviewed historical failures, which no execution path reads any more.
- Unchanged: the 110 s step and specification deadlines, the 180 s run deadline, the 8 s reserve, the 170 s organic-generation cap (`ORGANIC_GENERATION_TIMEOUT_CAP_MS`, so 100 s is not clamped), the 3,200-token output limit, the 10 s model-discovery bound, the failure codes, the no-retry rule, the model and provider, and all prompt text.

## Lock status

- `definition-method.ts` is not governed by any lock.
- `specification-service.ts` is governed by the mission-specification lock, so the patch adds a ledger entry at the top of its approval ledger and updates its fingerprint. No other lock changes.
- A changed limit needs Quintin's approval of this exact change. The ledger entry says it awaits his one-click approval. If he approves, that sentence should record his approval wording, and the fingerprint should be recomputed in the same commit.

## Hashes (temp copy at `a49e024`, computed the way the lock tests do)

| File or fingerprint | Old | New |
| --- | --- | --- |
| `lib/tracegrid/conductor/definition-method.ts` (not governed) | `9cd03d404c9e3595156bd046a030411e0c0aafc621818339c2b1b1b2ebb09608` | `986371099e84be4dec5787a49a0e5bedd460708a24ac3672711cd6c96e837d67` |
| `lib/tracegrid/conductor/specification-service.ts` | `254dad063f9eb5764f2f3e837d777b1d9cd855f52e9aab6ac8d9fd86826d61c7` | `9d43a68de6da274818bd437236f8cd630e07523082f92ed0f6ffb3368a02913b` |
| `docs/governance/mission-specification-lock.md` | `a687c56a98813806a18dc2aaa01cc0894ecce7aa93636a24e395de7ad8009ef9` | `d4015225b7b7a8cf8ca3c31ab463a029de81d3245a0fbe4972da19440a79dbac` |
| Mission-specification fingerprint (39 paths + doc), `tests/tracegrid-mission-specification-lock.test.ts` line 8 | `a736e99ec0c378b077bab7ed41a3336db12ac6141584fd5989d3f780ce150634` | `544406b19d786eb41d309608dc1b5de77496e1e3df7d261a45b4123fb80a3e7a` |

## Ledger paragraph in the patch

Top of `## Approval ledger` in `docs/governance/mission-specification-lock.md`:

> **2026-10-06 — Quintin, agent definitions get 100 seconds:** Changing a time limit needs Quintin's approval of the exact change, so this change awaits his one-click approval of `docs/proposals/2026-10-06-definition-timeout.patch`. On `gpt-6.1-sol` the specify stage took 51 seconds, past the 50-second Axiom Forge agent-definition limit, although its step command has 110 seconds. `DEFINITION_TIMEOUT_MS` in `lib/tracegrid/conductor/definition-method.ts` goes from 50,000 to 100,000 ms, and the method text that states it now says 100 seconds. In `lib/tracegrid/conductor/specification-service.ts` an owner-selected specification is aborted after at most 100,000 ms instead of 60,000, still never later than 8 seconds before the specification deadline. Each limit is its command's 110-second deadline less 10 seconds. The 110-second step and specification deadlines, the 180-second run deadline, the 170-second organic-generation cap, the 8-second reserve, the 3,200-token output limit, the failure codes, the no-retry rule, the model and provider, all agent prompt text, specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint.

## Tests (temp copy at `a49e024`, Windows)

- New `tests/tracegrid-definition-timeout.test.ts` (2 tests): the definition limit is 100 s and the organic generator does not clamp it; both definition paths cap at 100 s, 8 s inside unchanged 110 s deadlines.
- 122 of 123 pass across the 9 lock tests, the 5 conductor files, `definition-timeout` and `definition-recovery`. The one failure, `definition-recovery` "resume preserves completed preparation…", fails the same way at HEAD because `C:\tmp` does not exist on Windows.
