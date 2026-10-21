# Conductor model-call timeout (exact change for owner approval)

Patch: `docs/proposals/2026-10-03-conductor-model-timeout.patch`
Patch SHA-256: `7d11008d760670f4c17c17c098cbe2441e4b75cb01f40a8e231fbc1c88d29938`
Base: `eee1c6f`. `git apply --check` passes on that HEAD. Nothing here is applied.

## Why

Since `efacabc` the Conductor's Teable calls use `gpt-6.1-sol`. Planning takes 45 to 61 seconds and is cut off at 60 seconds, although every step command has 110 seconds. Commit `2057066` already reports the cut-off as a timeout. The limit itself sits in locked files, and a changed limit needs Quintin's approval of the exact change, so it is not covered by the standing approval.

## Three 60-second limits, not one

The shared client timeout in `lib/tracegrid/conductor/clients.ts` is not the only cap. `lib/tracegrid/conductor/interactive.ts` also aborts every stage's model call at `Math.min(60000, remaining()-8000)` and the plan discussion at `AbortSignal.timeout(60000)`. Raising only the client timeout would leave every call stopped at 60 seconds, so the patch raises all three to 100,000 ms. Every phase shares one client and every command deadline is 110 seconds, so the per-phase value is the same: 110 seconds less 10 seconds.

| Phase | Command deadline (unchanged) | Old limit | New limit |
| --- | --- | --- | --- |
| `tailor-specification`, `plan` (draft and final), `arguments`, `validate`, `analyze`, `consolidate`, `qa`, `report` | 110 s per step (`conductorClaimStep` in `store.ts`) | client 60 s; signal min(60 s, deadline − 8 s) | client 100 s; signal min(100 s, deadline − 8 s) |
| `plan-review` (plan discussion) | 110 s (`plan-review-store.ts`) | client 60 s; signal 60 s | client 100 s; signal 100 s |

Unchanged: the 110-second specification command deadline (`specification-store.ts`), the 180-second run deadline (`MAX_RUN_MS`), the 10-second start guard, the 8-second reserve, the 50-second Axiom Forge definition limit (`DEFINITION_TIMEOUT_MS`), the 150-second `creditResponse` ceiling, the failure code and status, the no-retry rule, the model and provider, and all prompt text. Stage calls still stop 8 seconds before their step deadline. The plan-discussion limit counts from the start of the call, so its preparation (snapshot and tool map, normally a few seconds) comes out of its 10-second margin.

## Governance

- `clients.ts` is governed by the mission-specification lock. `interactive.ts` is governed by the mission-specification and intake-ingestion locks.
- No lock document states the 60-second model-call limit or the 110-second deadlines. The "60 seconds" in the intake-context, intake-gates and intake-ingestion documents is the unrelated Qolaba outage memory. The `2057066` standing-approval entry names the 60-second limit only as the cause of the failure.
- The 4:18 PM request, “make all necessary fixes with pre-approval to ensure I can run a full mission”, is general and does not approve this exact change. The patch awaits Quintin's one-click approval.
- If he approves, each new ledger paragraph should be changed to record his approval wording, and the two fingerprints below recomputed in the same commit.

## Hashes (temp copy at `eee1c6f`, computed the way the lock tests do)

| File or fingerprint | Old | New |
| --- | --- | --- |
| `lib/tracegrid/conductor/clients.ts` | `2f87be818288158bc9b3b6f0105ed9752728b58d193547563792f58c5652e1d1` | `31644af08096c50e736ab133e9f66243a532716847d35653be371688daac37ad` |
| `lib/tracegrid/conductor/interactive.ts` | `27932a7de910c6fb2728c804e84ee83ae4cf2d2b9f47cc5f30b7825caaa7e2fe` | `13ff64064e93129a2b4840a6f2816f44fa10f139c5c2c3b60848ffdc687c9889` |
| `docs/governance/mission-specification-lock.md` | `22d3fccb0be04ceacea8006f42acc5b150bbe1a8f3eaf8b66b2fe319224a166e` | `10881280bc868d925f7d6f1731f6f513d73294bc4098e2313f1b8a43bf628e69` |
| `docs/governance/intake-ingestion-lock.md` | `29ac18c42acbe3f9a2247e3142b4f6c0314b5760dfac9f788cf31f5b1164f1af` | `838e3bc35271d60ecf90018b03bda04de569cb5093674027d283b6371e5ef225` |
| `tests/tracegrid-conductor-model-timeout.test.ts` (not governed) | `3daca41229216de3c88586d3e00e6749558d47f2847a2d94908acb1cbd351aa1` | `555064255ba9ac656bedf3f76527c39a169363c07599f9356c9561304cf69ccf` |
| Mission-specification fingerprint (39 paths + doc), `tests/tracegrid-mission-specification-lock.test.ts` line 8 | `c211ea1c0966966b96124fc429bba901a7b1fd41ae2a5e3ab186e0bf1734c824` | `f0702e9a48a861b081a6f166d43b313e9a931187210bf1c6732d23dd53b9980f` |
| Intake-ingestion fingerprint (26 paths + doc), `tests/tracegrid-intake-ingestion-lock.test.ts` line 8 | `b10e2512ef45f76e80e75dd81b90327276037c30a7466d9a2332e05488c87be3` | `f01fe96e5f2c6f2c1222d6ed1f0bd6c85f9773ae25713a6612ef5fa078e83110` |

The other seven locks are untouched.

## Ledger paragraphs in the patch

Top of `## Approval ledger` in `docs/governance/mission-specification-lock.md`:

> **2026-10-03 — Quintin, Conductor model calls get 100 seconds:** At 4:18 PM Quintin asked to “make all necessary fixes with pre-approval to ensure I can run a full mission.” Changing a time limit needs his approval of the exact change, so this change awaits his one-click approval of `docs/proposals/2026-10-03-conductor-model-timeout.patch`. Since `efacabc` the Conductor's Teable calls use `gpt-6.1-sol`, which takes 45 to 61 seconds to plan, and plan steps were cut off by the 60-second model-call limit although each step command has 110 seconds. The shared model client in `lib/tracegrid/conductor/clients.ts` now waits 100,000 ms instead of 60,000. In `lib/tracegrid/conductor/interactive.ts` a stage's model call is aborted after at most 100,000 ms instead of 60,000, never later than 8 seconds before the step deadline, and a plan-discussion call after 100,000 ms instead of 60,000. Each limit is its command's 110-second deadline less 10 seconds. The 110-second step, specification and plan-review deadlines, the 180-second run deadline, the 10-second start guard, the 8-second reserve, the 50-second definition limit, the failure code and status, the no-retry rule, the model and provider, all agent prompt text, specification choice, manual inheritance, immutable outputs, collection-plan acceptance, the locked foundation and the optimizer formula are unchanged. This entry records the fingerprint.

Top of `## Approval ledger` in `docs/governance/intake-ingestion-lock.md`, because `interactive.ts` is in both locks:

> **2026-10-03 — Quintin, Conductor model calls get 100 seconds:** the request is recorded in `docs/governance/mission-specification-lock.md`, and this exact change awaits his one-click approval of `docs/proposals/2026-10-03-conductor-model-timeout.patch`. In the shared Conductor in `lib/tracegrid/conductor/interactive.ts`, a stage's model call is aborted after at most 100,000 ms instead of 60,000, never later than 8 seconds before the step deadline, and a plan-discussion call after 100,000 ms instead of 60,000. Every deadline, native intake, Qolaba intake readings, uploaded-file Teable review, human-edit precedence, generation recovery and deferred learning are unchanged. This entry records the shared-file fingerprint.

## Tests (temp copy at `eee1c6f`, Windows)

- Without the patch: 113 of 113 pass across the 9 `*-lock.test.ts` files and the 5 conductor files (`conductor`, `manual-conductor`, `conductor-model-timeout`, `conductor-surface`, `conductor-routing`).
- With the patch: 115 of 115 pass. The 2 new tests in `tests/tracegrid-conductor-model-timeout.test.ts` check that the client schedules its request timer at 100,000 ms instead of 60,000, and that all three limits are 100 seconds while the three 110-second deadlines are unchanged.
