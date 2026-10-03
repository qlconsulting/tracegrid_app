# Interim Gemini fallback (awaiting owner approval)

Owner direction, 2026-10-03: “Use gemini in the interim”. The Teable AI proxy token is revoked (HTTP 401), so agent definitions and planning fail.

The provider module `lib/tracegrid/runtime/gemini-fallback.ts` and its tests are committed but not wired. `2026-10-03-gemini-interim-fallback.patch` wires them in and amends the locked rule. Apply it only after Quintin approves this exact change in writing:

```powershell
git apply docs/proposals/2026-10-03-gemini-interim-fallback.patch
```

## Behavior

- Teable AI stays first. Gemini serves a request only when Teable AI is unavailable: the credential is missing or rejected (HTTP 401 or 403), the model catalog fails with HTTP 408, 429 or 5xx, times out or cannot be reached, or a generation is refused with one of those statuses. Teable is tried first again 30 seconds after a failure.
- A Teable request that was sent and then timed out is not resent, because its outcome is unknown.
- The fallback covers every Teable credit-model call: uploaded-file source review, prompt generation, agent definitions, Conductor planning, plan review, every cognitive stage and mission questions. Qolaba intake readings keep their routing.
- Prompts, output tools, schemas, validation, citation checks and deadlines are unchanged. The Anthropic Messages request is translated to Gemini `generateContent` and back. Gemini thought signatures travel in the tool-use identifiers.
- Each cognitive run records the providers and models that served it in `intelligence`. Agent definitions record `gemini-interim:<model>`. Intake generations record the fallback model label.
- `blockers()` clears when Teable or `GEMINI_API_KEY` is configured.

## Configuration

- `GEMINI_API_KEY`: required. Use a key from a billing-enabled project, so prompts are not used to train Google models.
- `GEMINI_FALLBACK_FAST_MODEL`: optional. Defaults to `gemini-3.8-flash`. Used for intake, cognitive stages, planning and plan review.
- `GEMINI_FALLBACK_PLANNING_MODEL`: optional. Defaults to `gemini-3.8-flash`. Used for agent definitions and prompt generation. Set it to `gemini-3.1-pro-preview` for deeper reasoning at higher cost and latency.

## Lock values (base `4fc56a0`)

| Value | Old | New |
| --- | --- | --- |
| Intake ingestion fingerprint | `1960ff593d20ddbba13ea1e50f0d6000594ed3b3b5a7e83e85a83cacc525799c` | `e36a3c91cac69e9678592dccd9c069a38045f324caee32affffad0f56dbee886` |
| Mission specification fingerprint | `f6582905879ae61c3757b0b8bac971031cd137426702ab5927facac9b2933c80` | `96043c3bce894d0bd0e9dbf0bc3896bf85af32a6fdcccac0a62bb586652dfb4c` |
| `docs/governance/intake-context-lock.md` | `6900d35b8ad17a1c2287e624a86cd3c3e8c098e81ea20579007eae11859d473f` | `35227a08db14d2927af6d08b2fd300d2adb9cf4981be0f1444af6906d619ae30` |

If another locked package lands first, rebase the patch and recompute these three values. With the patch applied, the nine lock tests, the Workers fetch guard and the fallback tests pass.
