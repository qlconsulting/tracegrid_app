# Proportional claim gate (exact change for owner approval)

Patch: `docs/proposals/2026-10-03-claim-gate-proportional.patch`
Patch SHA-256: `9bebf2a90f1ab5df6afe89d78626490e45828248d6f51a87ea1787f070db4cc2`
Base: `e83e05b`. `git apply --check` passes on that HEAD. Nothing here is applied.

## Why

On the CBS article, a single "$27 billion" sentence made `mayAugmentIntake` false for the whole page, so a long, coherent news article filled nothing. Today one quantified or authorization claim anywhere in a source blocks every field.

## What the patch does

- `lib/tracegrid/intake/intake-gates.ts`: `mayAugmentIntake` still requires coherent text of at least 20 characters. It now also allows a source that is at least 2,000 characters (`PROPORTIONAL_SOURCE_MINIMUM`) when its claim sentences are at most one in ten (`claimsAreIsolated`). Claim-free coherent text behaves as before. A short or claim-dense source still fills nothing.
- `lib/tracegrid/intake/prefill.ts`: after grounding, every descriptor or suggestion whose quote is, or lies within, a claim sentence is withheld (`quoteCarriesUnsupportedClaim`). The claims stay listed for validation and are never treated as established.
- `lib/tracegrid/intake/prefill-contracts.ts`: `SOURCE_REVIEW_CONTRACT_VERSION` goes from 10 to 11, so earlier source reviews are not reused under the new rule.
- `lib/tracegrid/intake/service.ts`: the source-review step text and revision reason describe v11. The text is placed before "Source-review v10 withholds".
- Tests: `tests/tracegrid-claim-gate-proportional.test.ts` (3 tests), plus the new test added to `test:intake-gates-lock` and `test:mission-review` in `package.json` (not governed).

## Directive text

Unchanged branches: too short, incoherent, and claim-free.

**Old claims branch (any claim):**

```text
RECEIVED INFORMATION. Keep this reference for validation. It is not factual merely because it was ingested. Unsupported claims: ${claims.length}. ${first two claims, 160 characters each, joined by " | "} Do not fill intake from this text and do not treat these claims as established.
```

**New, claims not isolated (short or claim-dense source), with the same wording as before:**

```text
RECEIVED INFORMATION. Keep this reference for validation. It is not factual merely because it was ingested. Unsupported claims: ${claims.length}. ${first two claims, 160 characters each, joined by " | "} Do not fill intake from this text and do not treat these claims as established.
```

**New, claims isolated (at least 2,000 characters, at most one sentence in ten):**

```text
RECEIVED INFORMATION. Keep this reference for validation. It is not factual merely because it was ingested. Unsupported claims: ${claims.length}. ${first two claims, 160 characters each, joined by " | "} These claim sentences are isolated in a longer coherent text. Do not fill intake from them or quote them as support, and do not treat them as established. Other quoted context may help the human. It does not by itself change the approved mission boundary. ${MISSION_ANCHOR_DIRECTIVE}
```

`MISSION_ANCHOR_DIRECTIVE` is the unchanged constant from `lib/tracegrid/intake/mission-anchor.ts`. The claim-free branch already appends it.

## Lock-doc lines and fingerprints touched

| Document or test | Lines |
| --- | --- |
| `docs/governance/intake-gates-lock.md` | Line 40: an amended bullet on when ingested text may fill fields. New section "## Owner-approved proportional claim gate — 2026-10-03" at lines 142 to 147, before `## Non-goals`. |
| `docs/governance/intake-ingestion-lock.md` | A new top ledger paragraph at line 52, above the 2026-10-03 "no learning reads during execution" entry. |
| `docs/governance/intake-context-lock.md` | A new top ledger bullet at line 30. |
| `tests/tracegrid-intake-gates-lock.test.ts` | Lines 25, 35 and 41: the `intake-gates.ts`, `prefill-contracts.ts` and `prefill.ts` hashes. |
| `tests/tracegrid-intake-context-lock.test.ts` | Line 11: the context-lock doc hash. |
| `tests/tracegrid-intake-ingestion-lock.test.ts` | Line 8: the ingestion fingerprint. |
| Mission-specification fingerprint | Not touched. |

## Hashes (computed from a temp copy at base `e83e05b`)

| File or fingerprint | Old | New |
| --- | --- | --- |
| `lib/tracegrid/intake/intake-gates.ts` | `7e8e3c203d4c7b2fba693c022db54f4ec0c37b4679e5c4ce362230b9feea328f` | `f4fb016829cdacba6b16a41b774ac7f9661aa8d5336956996d97e636bc3f471d` |
| `lib/tracegrid/intake/prefill.ts` | `d9110d0539f62475fe59be31ef61f7b10c4541f37dad1eb80a03e59d7408f7e5` | `695244b6aa9907f8b632409e1f2b2be02e9e53da422f39aeb56e7fd0e2a4ff4f` |
| `lib/tracegrid/intake/prefill-contracts.ts` | `dd71719bcc3f7a1f5187cf5a7571f6d327f840e466830e97ef4751f16c2dbe6b` | `f7c327568100488789f5cd15e3b2166d53e1e503ca96ba52589e3d963dcbbf3a` |
| `lib/tracegrid/intake/service.ts` (in the ingestion fingerprint) | `9416bbdaa3d88a537ef6f4a128bb4a8bba7ccea7428bda9221e7929629bfad48` | `8bfe8a3cc5e53cde308d12aeeb686efbda849af15ed7fe0f1acbb791b5ea953c` |
| `docs/governance/intake-context-lock.md` | `6900d35b8ad17a1c2287e624a86cd3c3e8c098e81ea20579007eae11859d473f` | `c31648d9bab11bf637956b098d43a2ac8bfdb146088e3e85025405a861a512d1` |
| `docs/governance/intake-ingestion-lock.md` (in the fingerprint) | `eb6f7824fa5fc83989d506e2460dffdec2e7b5eabb63bcc6ba534ea838403479` | `73276823dfa47cfb4f7185434557a69749ade00f8cdff58220e2c59da7d4846e` |
| `docs/governance/intake-gates-lock.md` (not hash-locked) | `43d1f0794894b6e7f10455aec5b90e7b124759ea4301b1b285fb11ccc2e82573` | `393fa87ff4219b1cc46efcc1329a51664c8433ee7ea77f90f0a9aec9161a13c2` |
| Intake-ingestion fingerprint (26 paths + doc) | `de09c409b282475dda3fcec6ea4ff565e4fb8326549f0a13315fa95f9c6b69c3` | `76f2a35f5c1ef72f17cca2ddfd324a37d1f810d8cd2972dbb68a076788f1ad9d` |
| Mission-specification fingerprint | `9fd087312ea263dbedce55ed8eb24875a227cec4bf1e4595bbaa62967190f5bb` | unchanged |

## Tests with the patch applied (temp copy at `e83e05b`)

- 115 of 115 pass across 18 files: all 9 `*-lock.test.ts` files, `claim-gate-proportional` (3 tests), `qolaba-intake`, `chat-intake`, `source-review-contract`, `intake-context`, `native-intake`, `intake-follow-up`, `intake-reliability` and `public-source-recovery`.
- On the earlier base `1fbc434`, the mission-review, intake and source suites passed as well. Five tests failed there, but they fail identically without the patch:
  - `long-source` and `definition-recovery`: `/tmp` is missing on Windows;
  - `axiom-organic`: Windows path separators;
  - `false-intake-100k`: an existing scope, outputs, deliverable, urgency and conductor list;
  - `intake-deferred-learning`: the NoCodeBackend journal is unavailable.
- ESLint is clean on the changed files. `tsc` reports only the existing `prefill.ts` source-scope and format typing errors, which are present at baseline; this patch shifts them by one line.

## Sequencing with the Qolaba-to-Teable fallback package

`docs/proposals/2026-10-03-intake-qolaba-teable-fallback.patch` changes the same lines:

- `service.ts` line 52, next to this patch's line 51;
- the ingestion and context ledger tops;
- the context-lock doc hash and the ingestion fingerprint lines.

Each package's hashes are computed on its own. Whichever is approved second must be rebased onto the first, with the context-doc hash and ingestion fingerprint recomputed. The gates-lock hashes do not overlap: this patch changes `intake-gates.ts`, `prefill.ts` and `prefill-contracts.ts`, and the fallback changes `contracts.ts`.
