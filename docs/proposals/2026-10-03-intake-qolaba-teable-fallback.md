# Teable fallback when Qolaba fails (exact change for owner approval)

Owner decision, 2026-10-03 1:14 PM: “Resort to teable if qolaba fails”.

Patch: `docs/proposals/2026-10-03-intake-qolaba-teable-fallback.patch`
Patch SHA-256: `9eabf94b01e0dcdd7e263befc813df56f8016c5b3fe14d8bdc67502482497c90`
Base: `7e57350` (after `6baad4e`, the learning-hold commit). `git apply --check` passes on that HEAD.

This is a governed provider decision, so it is not a standing-approval fix. Nothing here is applied.

## Why

Qolaba returned HTTP 503 (maintenance, `Retry-After: 3600`). Request review, cue preview and source review of a URL or pasted text route only to Qolaba, so every reading fell back to the quoted offline answer. The new Teable key works: an optimize run completed on Teable at the same time. Nothing was stale and no env var was wrong. This was the routing working as currently governed, not a bug.

## What the patch does

- Every Qolaba intake reading (request review, cue preview, source review of a URL or pasted text) still goes to Qolaba first.
- These failures send the same reading once to Teable through `getCreditModel` and `creditResponse`: no Qolaba key, HTTP 401 or 403, HTTP 404, 408, 429 or 5xx, or a network failure with no response. The prompt, output schema, intake accounting, quote grounding and 150-second deadline stay the same.
- There is no fallback for:
  - an invalid or unaccounted response, a schema failure or any other `provider_error`;
  - a timeout or cancellation, because the request may have reached Qolaba;
  - an outage after a Qolaba context-tool round or completion turn, because Teable would repeat work Qolaba already did (rule 8: no retry of uncertain results).
- The offline reading appears only when both providers are unavailable. Teable failures are reported with the existing offline-class messages: "rejected its credential" for 401 or 403, otherwise "models are currently unavailable". The service then keeps its quoted local reading as it does today.
- After a Qolaba failure, one server instance skips Qolaba for 60 seconds. This is stored as a timestamp (`qolabaUnavailableUntil`), never as a shared promise. A missing key sends no request and is not remembered.
- Each intake operation records `intelligence: { provider, model, fallback? }`. Examples: `{ provider: 'qolaba', model: 'google/gemini-2.5-flash' }` or `{ provider: 'teable', model: <Teable system model>, fallback: true }`.
- Uploaded-file source review, prompt, optimize and mission execution are unchanged and stay on Teable. No new provider, credential or environment variable is added.

## Lock text and ledgers

| Document | Lines touched |
| --- | --- |
| `docs/governance/intake-context-lock.md` | Rule 5 (line 21): adds the fallback conditions after “…use the intake Qolaba chat credential.” and keeps “There is no other bring-your-own-key fallback.” A new top ledger bullet (line 30) quotes “Resort to teable if qolaba fails”. |
| `docs/governance/intake-ingestion-lock.md` | Line 7: adds one sentence after the Qolaba sentence. A new top ledger paragraph (line 52) quotes the decision, above the 2026-10-03 “no learning reads during execution” entry. |
| `docs/governance/intake-gates-lock.md` | A new section, “Owner-approved Teable fallback for Qolaba intake — 2026-10-03”, before `## Non-goals` (lines 142 to 145), for the `contracts.ts` hash. |
| `docs/governance/mission-specification-lock.md` | Not touched. |

## Code lines touched (at base `7e57350`)

| File | Hunks |
| --- | --- |
| `lib/tracegrid/ai.ts` | Line 1 (import `QolabaUnavailable`), line 25 (import `IntakeIntelligence`), line 33 (`GenerationContext.served`), lines 118 to 133 of `generate()`, rewritten as lines 118 to 158 (Qolaba first, Teable fallback, memory, `forgetQolabaOutage`, `teableUnavailable`). |
| `lib/tracegrid/intake/qolaba.ts` | Lines 34 to 57: `QolabaUnavailable`, the status mapping, the missing-key error and the network-error wrap. |
| `lib/tracegrid/chat/qolaba-response.ts` | Line 6 (import) and lines 32 to 41: first-round-only fallback. |
| `lib/tracegrid/intake/contracts.ts` | Line 33: the `IntakeIntelligence` type and the optional `intelligence` on `StoredIntakeOperation`. |
| `lib/tracegrid/intake/service.ts` | Line 52: the `served` callback in `cognitive()`. |
| `tests/tracegrid-qolaba-intake.test.ts` | Import, `afterEach` reset, and the two missing- and rejected-credential tests, which now expect the fallback. |
| `tests/tracegrid-intake-qolaba-teable-fallback.test.ts` | New: 8 fake-fetch tests. |
| Lock tests | One hash line each: gates line 19, context line 11, ingestion line 8. |

The lock wiring checks on `ai.ts` still match: `qolabaIntakeResponse`, `intakeChannel==='source'?intakeSourcePage`, `await getCreditModel(context.preview ? 'sm' : undefined)`, and `creditResponse(…context:reviewContext…)`.

## Overlap with the interim intelligence chain package

The hunks below were read from `docs/proposals/2026-10-03-gemini-interim-fallback.patch`. Commit `f746e24` replaced it with `docs/proposals/2026-10-03-interim-intelligence-chain.patch`, so recheck them against that file. The earlier patch touches the same hunks in:

- `ai.ts`: its @@ -123 Teable `creditResponse` line in `generate()` is inside this patch's rewritten block, and its imports at @@ -27 sit near this patch's line 25.
- `intake-context-lock.md`: @@ -18 (rule 5) and @@ -27 (ledger top).
- `intake-ingestion-lock.md`: @@ -4 (line 7) and @@ -49 (ledger top).
- The context and ingestion lock-test hash lines.

Whichever lands second has to be rebased. Rule 5 and line 7 then need both texts, and both hashes and the fingerprint must be recomputed. The Gemini package says “Qolaba intake readings keep their routing”, so it does not provide this fallback.

## Hashes (computed from a temp copy at base `7e57350`)

| File or fingerprint | Lock | Old | New |
| --- | --- | --- | --- |
| `lib/tracegrid/intake/contracts.ts` | Intake gates | `413ae27d986f2a5e70b948798dae029f6b706435ec2596147a36b4b0ea62050c` | `22d2b7f54f3359f47d303818ccb39e082d7d5f7b1a0fd4196f17f006818e332d` |
| `docs/governance/intake-context-lock.md` | Intake context | `6900d35b8ad17a1c2287e624a86cd3c3e8c098e81ea20579007eae11859d473f` | `d4537bcb51b3acc8cfe8de348ae75eb05b7a8fe0f5a3547c827fb1ec1ad10b68` |
| Intake-ingestion fingerprint (26 paths + doc) | Intake ingestion | `de09c409b282475dda3fcec6ea4ff565e4fb8326549f0a13315fa95f9c6b69c3` | `f0cf12769842055359ab3edab78f99176d0cf3bdd85ef3d39e34f9c6e1a42e63` |
| `lib/tracegrid/intake/service.ts` | In the ingestion fingerprint | `9416bbdaa3d88a537ef6f4a128bb4a8bba7ccea7428bda9221e7929629bfad48` | `b5937be94c48b6adbc2c7ef7b8c473ccac24cdf654107e7d492eb2cbe82ede0b` |
| `docs/governance/intake-ingestion-lock.md` | In the ingestion fingerprint | `eb6f7824fa5fc83989d506e2460dffdec2e7b5eabb63bcc6ba534ea838403479` | `f73c4288654907e453af22b395d532aaab31e94a4722223c1770e491fc8abaf8` |
| `docs/governance/intake-gates-lock.md` | Not hash-locked | `43d1f0794894b6e7f10455aec5b90e7b124759ea4301b1b285fb11ccc2e82573` | `d0895a669aead5df46e8134446ef99fd0d7cd130899f81c3ee8d8e0276754cd9` |
| `lib/tracegrid/ai.ts` | Wiring regexes only | `faa66618acf6ece2b86cdfc6a8e59ca88ca145a6db95d55ca0d2a6051552bf35` | `f749c4a411d44ccae8b2eab59979fd75c49f9130ad959efaac2582ac252cc005` |
| `lib/tracegrid/intake/qolaba.ts` | Not hash-locked | `f88fa9a2fea4af30d9dfecd58fd8a5b1822fd36c1f6604252dbe2e1d09672c02` | `03aba8b5ebfc0201943e5f9a0028ffe22b0ffa7b781c1e95e9196a3ed812b044` |
| `lib/tracegrid/chat/qolaba-response.ts` | Not hash-locked | `942ef8b484390b2d681dfc49268380b5330e3c713185d902aa785ea059eb8761` | `9dfdccb96838aa73ff466c14d8091f7dcfcf5892244fa60fdd0c80bf62a0d808` |
| Mission-specification fingerprint | Mission spec | `9fd087312ea263dbedce55ed8eb24875a227cec4bf1e4595bbaa62967190f5bb` | unchanged |

## Tests with the patch applied (temp copy at `7e57350`)

- 137 of 137 pass across 20 files: all 9 `*-lock.test.ts` files, the new fallback tests, `qolaba-intake`, `chat-intake`, `intelligence-fallback`, `source-review-contract`, `intake-context`, `native-intake`, `intake-generation-recovery`, `intake-background`, `teable-model-selection` and `no-execution-learning-reads`.
- The new fake-fetch tests:
  - Qolaba 503 then Teable OK: the same prompt reaches Teable, and `{provider:'teable',model:'test-system-model',fallback:true}` is recorded. The next reading skips Qolaba.
  - A Qolaba success records Qolaba and never calls Teable.
  - Both providers failing, as a Teable catalog 503, a Teable messages 500 or a Teable network error: `not_configured` with an offline-class message, so the offline reading is kept.
  - A Qolaba schema failure (bad result) and an invalid response (two tool calls): no Teable call.
  - A Qolaba timeout or abort: no Teable call.
- ESLint is clean on the changed files. `tsc --noEmit` reports no errors in them; its existing errors are in other files.
