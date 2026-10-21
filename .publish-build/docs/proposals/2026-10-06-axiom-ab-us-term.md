# Axiom Forge optimize: keep U.S.-named tools out of briefs for missions that don't name the U.S. (exact change for owner approval)

Patch: `docs/proposals/2026-10-06-axiom-ab-us-term.patch`
Patch SHA-256: `eac2ae49ad1efe50e9060e48a12ad8d62c0bd1852c53d0c846edae66968c2fcb`
Base: `d5605ae` with `docs/proposals/2026-10-06-axiom-optimize-budget.patch` applied first, because both edit the Axiom lock document and its lock test. Applying both in order to a clean export of `d5605ae` reproduces the tested files byte for byte. Nothing here is applied.

## Why the A/B proof fails at HEAD

- The A/B stress proof already fails at `d5605ae`, before either package: in 8,140 of 250,000 arm-B missions (foreign-centric, with no U.S. entity in the request), the brief names a U.S. entity.
- In samples, every hit was a tool line for the Entity and record research collector (`a7`). One example: a Lagos, Nigeria mission was told "Use Bright Data MCP first. Use FBI Crime Data Explorer MCP only after Bright Data MCP fails." No other brief text added a U.S. term.
- Cause: `toolPlan` in `lib/tracegrid/intake/mission-optimize.ts` takes each lane's first and backup tool in connected catalog order, whatever the mission is about. The catalog lists two FBI tools for `a7` ("FBI Crime Data Explorer MCP" is sixth, "FBI Crime Data" comes later). So whenever too few of the tools above them are connected, an FBI tool lands in the brief.

## What the patch changes

- `toolPlan` skips a tool whose name matches the formula's own U.S. pattern (`unitedStates`) when the mission does not name the United States. The formula already makes that check for every mission. The next connected tool in catalog order takes the skipped tool's place, and every connected tool stays available to the Mission Conductor and Planning Agent. Missions that name the United States plan exactly as before. Today only the two FBI tools match the pattern.
- A first version applied the skip only to localized missions, which cut the failures from 8,140 to 4. The remaining 4 were French-centric missions whose request text was mostly placeholder words, so the formula found no locality or language; this is why the rule covers every mission that does not name the U.S.
- The formula version goes from `axiom-forge-optimize/5` to `/6`, so the runtime fingerprint changes.
- The A/B and million proofs check tools against connected catalog order. Their `expectedTools` now skips U.S.-named tools when the request and mission name contain no U.S. term. Every other check is unchanged, including the U.S.-entity check, which now passes.
- A ledger entry goes directly below Package A's entry, so the first ledger line stays Quintin's quote, and the new hashes go into `tests/tracegrid-axiom-optimize-lock.test.ts`.

## Lock status

This changes the locked formula, its output, its fingerprint and two locked proof tests. Neither standing approval covers it, so it needs Quintin's approval of this exact patch.

## Hashes and fingerprint (temp copy at `d5605ae` with Package A, computed the way the lock tests do)

| File or fingerprint | Before (with Package A) | After |
| --- | --- | --- |
| `lib/tracegrid/intake/mission-optimize.ts` | `b28214fffd8c6d754c5370e237e4616e7312bea27f8783dc344b78a01d2fc742` | `f7f2815a8ebd828fd7a2a8a8c831e86220b367f5e7a4664587afcd8694c4f34a` |
| `tests/tracegrid-mission-optimize-ab.test.ts` | `9b4dfe7e6a8d5f8ee7c808a13000199d3c23d58b1302ed488c0aa197c2648888` | `35dac4953dc388f0bc3f021fda66e78da5f93eda7f05498766ca4f3c42be3265` |
| `tests/tracegrid-mission-optimize-million.test.ts` | `aefba3cbc63a5ffaf8ae2b4d144d4afc0b61c9b4714a1adaa0f08e628516d1fa` | `be49317bd1af8e7c89f5781030b3135bb61c1265216ce2c5546a2ca9917a033f` |
| `docs/governance/axiom-forge-optimize-lock.md` | `2f2062ae3d11d3833bb0d7ad190be91d029338992e4075e2035076034a86437f` | `1b012f33b9ae4780084822d8846c5daf2ea5155bc9b16952c5e19ab21652690e` |
| `tests/tracegrid-axiom-optimize-lock.test.ts` | `a1db8a29bd7cef18b2e9c2a4bee2a4752eaec62f9d7ed4f2624faaf0d167dcb9` | `5f5984154896e32342ee1c41741606397aac1dce810912be6f171c7f501ed73c` |
| Runtime fingerprint `OPTIMIZATION_FINGERPRINT` | `a922c65dc360b19d856422b83c4caa79c73c817297086ce0f8435be76abf680e` | `c61db2c7174f874d9fd12dfbd0eee3102a9153d634cd1358486175c08b1a388a` |

The fingerprint changes only through the version string. The fixture catalog's tools (Alpha to Echo) name no U.S. entity, so the fixture briefs are byte-identical. Adding a fixture with a U.S.-named tool would make the fingerprint guard this rule directly; that is a further change he can ask for.

## Results on the temp copy

| Test | At `d5605ae` | With Package A and this patch |
| --- | --- | --- |
| `tracegrid-mission-optimize-ab` (250,000 per arm) | Fails: 8,140 U.S.-entity briefs | Passes: no invariant failure in either arm |
| `tracegrid-mission-optimize-million` (1,000,000 missions) | No invariant failures, but optimized lost sources 0.3080 is not below baseline 0.2997 | Same: no invariant failures, including tool order, and the same 0.3080 against 0.2997 |
| `tracegrid-mission-optimize` (unit proof) | Passes | 8 of 8 pass |
| `tracegrid-axiom-optimize-lock` (hashes, ledger, formula `/6`, fingerprint) | Passes | 7 of 7 pass |
| The other 8 lock tests and `tracegrid-axiom-prompt-budget` | Pass | All pass |

The million proof's lost-sources check fails with identical numbers on a clean export of `d5605ae`, so this patch neither causes nor fixes it. It is a separate, pre-existing issue in the simulation's tool-rescue outcomes and needs its own investigation.
