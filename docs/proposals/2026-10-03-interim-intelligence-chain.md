# Interim intelligence chain: change package for owner approval

Status: **awaiting Quintin's exact written approval.** Nothing in this package is applied. It replaces the withdrawn direct-Gemini package (`2026-10-03-gemini-interim-fallback`).

Owner requests: “Use gemini in the interim”, then “Use qolaba”, then the choice “Build both: Teable AI first, then Qolaba's Gemini, then direct Gemini, using whichever answers”.

## What it does

The Teable AI proxy token is revoked (HTTP 401), so agent definitions and planning fail. With this package every Teable credit-model call goes through a fixed chain:

1. **Teable AI**, unchanged and always first.
2. **Qolaba** chat completions, `google/gemini-2.5-flash`, server-side `QOLABA_API_KEY`. Provider web tools are off (`built_in_tools: 'none'`).
3. **Direct Gemini** `generateContent`, server-side `GEMINI_API_KEY` in `x-goog-api-key`, pinned model from `GEMINI_FALLBACK_FAST_MODEL` / `GEMINI_FALLBACK_PLANNING_MODEL` (default `gemini-3.8-flash`).

The chain moves to the next provider only when the current one is unavailable:
- its key is missing;
- it returns HTTP 401, 402, 403, 404, 408, 429 or 5xx, or a redirect;
- it cannot be reached;
- its own attempt timeout passes;
- for Teable only, its model catalog fails in one of those ways, including a 15-second probe timeout.

The attempt timeouts are `QOLABA_FALLBACK_TIMEOUT_MS` (default 35 s) and `GEMINI_FALLBACK_TIMEOUT_MS` (default: the caller's deadline).

The chain does not move on, and returns the error, when:
- the provider returns a content, schema or validation failure (HTTP 400/422, or unreadable tool arguments);
- the caller cancels;
- a Teable generation that was sent reaches the caller's deadline.

Every attempt stays inside the caller's existing deadline. Prompts, output tools, schemas, citation checks, bounded tool rounds and approvals are unchanged.

A failed provider is skipped for 30 seconds in that isolate. Only timestamps are kept; no promise is shared between requests. After that, Teable is tried first again.

Each cognitive run records every provider and model that served it, with the reasons earlier providers were skipped, for example: `{ provider: 'gemini', model: 'gemini:gemini-3.8-flash', fallbackReason: 'teable:http-401; qolaba:http-503' }`.

`blockers()` no longer blocks a mission when Qolaba or Gemini is configured. There are no UI changes.

The chain itself is already committed, unwired, in `lib/tracegrid/runtime/intelligence-fallback.ts` (commit `1d9a576`, 23 fake-fetch tests).

## Patch

`docs/proposals/2026-10-03-interim-intelligence-chain.patch`
- SHA-256 `17ea9506e5b322df29fb222899e4abf6ebef249dc9c656be112599ee488fafae`
- base `b9817bc`
- 14 files, +198 / −36
- apply with `git apply docs/proposals/2026-10-03-interim-intelligence-chain.patch`

| File | Lock | Change |
| --- | --- | --- |
| `lib/tracegrid/conductor/clients.ts` | mission specification | `blockers(){return intelligenceBlockers();}` |
| `lib/tracegrid/runtime/learning.ts` | intake ingestion | `CognitiveRun.intelligence?: IntelligenceAttribution[]` |
| `lib/tracegrid/runtime/durable-store.ts` | intake ingestion, mission specification | wraps generation in `withIntelligenceAttribution`; saves `saved.intelligence` |
| `docs/governance/intake-ingestion-lock.md` | intake ingestion | rule text replaces “No other bring-your-own-key fallback” context; new ledger entry first |
| `docs/governance/mission-specification-lock.md` | mission specification | new ledger entry first |
| `docs/governance/intake-context-lock.md` | complete intake context | rule 5 amended; new ledger entry |
| `lib/tracegrid/runtime/api-call.ts` | wiring | `intelligenceClient` uses `teableWithFallback(coordinatedFetch(...))` |
| `lib/tracegrid/ai.ts` | wiring | `getCreditModel` returns `tracegrid-interim:fast/planning` when Teable is unavailable |
| `axiom-forge/app/api/ai/generation.ts` | wiring | `generateAi` uses the chain on catalog, status or network failure and returns the served model |
| `tests/tracegrid-intake-ingestion-lock.test.ts` | test | fingerprint |
| `tests/tracegrid-mission-specification-lock.test.ts` | test | fingerprint |
| `tests/tracegrid-intake-context-lock.test.ts` | test | doc hash |
| `tests/tracegrid-axiom-organic.test.ts` | test | clears `GEMINI_API_KEY` and `QOLABA_API_KEY` around the not-configured check |
| `tests/tracegrid-intelligence-fallback-wiring.test.ts` | new test | 6 wiring tests |

## Hashes and fingerprints (computed outside the repository)

| Value | Old (HEAD `b9817bc`) | New |
| --- | --- | --- |
| intake-ingestion fingerprint | `de09c409b282475dda3fcec6ea4ff565e4fb8326549f0a13315fa95f9c6b69c3` | `dd3aedbccf0e6f7fea1737ddcb27d3b281a4cdd262ef085d168d6be42d2b9156` |
| mission-specification fingerprint | `9fd087312ea263dbedce55ed8eb24875a227cec4bf1e4595bbaa62967190f5bb` | `4b37e11051769fc36fd30d2441ade4b3307d5d0998f888e917a01543178e2667` |
| `docs/governance/intake-context-lock.md` | `6900d35b8ad17a1c2287e624a86cd3c3e8c098e81ea20579007eae11859d473f` | `9a167ee816082bae54d5019e743f7fda9e24a062e3bf5c534a71fa85801534c2` |
| `lib/tracegrid/conductor/clients.ts` | `83801f650d01beee12516bc1dc4206785a0596b1bc21b4c8cf5be9f3f2b95343` | `9ec1f6c1b2bbb6a981d67d5fd97ff3394b2c0382686a9f1dc50e109f37910be8` |
| `lib/tracegrid/runtime/durable-store.ts` | `89427523ceeb7013267e0356f1e5c8a91cc39bdaf4105f383cdcf8c1fced5bf8` | `4c3073b6559fadd2713985cd6d4d986f9e1352be145f5326ca10eb2aca265275` |
| `lib/tracegrid/runtime/learning.ts` | `4aa3bfaac5ada1d84ff6203ae3e6811703c8b02b67983a615c00582f5e066f7e` | `c1b6bc106215880492d0edf9539c041efc55311134843d3b482e301297d474d9` |
| `docs/governance/intake-ingestion-lock.md` | `eb6f7824fa5fc83989d506e2460dffdec2e7b5eabb63bcc6ba534ea838403479` | `7c4dde12d34617680770a00409fe01c9edce94dde0f398e7a33fe78f9264b34d` |
| `docs/governance/mission-specification-lock.md` | `15816c1d8d285160a34af8424bfaf56d94b18cfbdf5b6661efa7dbc226c538fb` | `ad6e4a5b3a7d841b5d4bf7e860b7b915772aaa25d7c8204f9af2ee4406c3398b` |

Lines touched:
- `tests/tracegrid-intake-ingestion-lock.test.ts` line 8: `approvalFingerprint`;
- `tests/tracegrid-mission-specification-lock.test.ts` line 8: `approvalFingerprint`;
- `tests/tracegrid-intake-context-lock.test.ts` line 11: the `docs/governance/intake-context-lock.md` hash.

Ledger entries, newest first:
- `intake-ingestion-lock.md` line 52;
- `mission-specification-lock.md` line 31;
- `intake-context-lock.md` line 30.

The rule text changes are on `intake-ingestion-lock.md` line 7 and `intake-context-lock.md` rule 5 (line 21).

The patch was rebased onto the owner-approved learning-deferral, development-hold and newest-GPT commits. The Teable model choice (`latestOpenAiGpt`) is unchanged; the chain wraps it.

## Verification with the patch applied

- The lock, guard and related suites ran 164 tests. All 9 lock tests pass, and so do `tracegrid-workers-fetch` (redirect `'manual'`), the chain tests and the wiring tests.
- 4 tests fail, and each fails identically on HEAD without the patch:
  - the Windows path check in "TraceGrid callers do not import dark Axiom Forge routes";
  - "resume preserves completed preparation…";
  - "the learning storage boundary…";
  - "approved private local queue…".
- The full suite at the earlier base matched its pre-patch failures one for one.
- The typecheck reports no errors in the touched files.

## Not done

- Live check: Qolaba answered 503 at 12:40 and 12:55, and direct Gemini answers 402 (prepayment credits depleted). A single 1-token status-only call waits until one of them recovers.
- No Worker secrets set, no deploy, no live mission. The run-publication development hold is in place upstream.
