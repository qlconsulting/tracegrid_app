# CBS URL intake repair — 2026-09-24

Request: `cmmfTV7QwkLXQay2y2A`. This implementation and its final commit complete that request; a duplicate queued dispatch must use this result rather than implement or execute it again.

## Result

The existing TraceGrid intake now performs a bounded, DNS-pinned public GET before considering browser permissions. The exact requested URL, `https://www.cbsnews.com/news/senate-iran-war-powers-resolution-vote/`, returned HTTP 200, the title “Iran war powers measure falls short in Senate, despite new GOP support”, 6,525 readable characters, `public-page`, unchanged original/final CBS URLs, and zero browser attempts. Authenticated browser fetch was used; saved workspace comparisons were unchanged. This matches the supplied live StratSight baseline.

Full-article live a1 source review `e146612a-a900-4980-9c6e-e1c5b4636b35` completed under server contract v3 at `2026-09-24T23:41:12.404Z`. It returned an attributed two-sentence summary, five quoted descriptors, and proposed name, objective, focus, keywords and source scope. Source suggestions still require human adoption to establish an objective. No operational mission was started.

The coordinating browser verification subsequently confirmed real cues `586d0656-ced5-4731-ba2f-3c003bff2c82` and real review `fcccc8bc-9ffb-4467-9018-79e270b6bb39`, both completed, with qualification ready after the human request. All 6,525 characters, final URL, and supporting material survived subsequent review. A title edited during extraction, deliberately blank keywords, and a cleared Where descriptor were preserved. One source request and one source-review request; no client runtime errors, mobile width 390/390, and no mission/workspace writes. Browser interception isolated those writes. These are real model/intake results, not operational intelligence or independent evidence QA.

## Implementation

- `source-retrieval/direct.ts`: GET only; no HEAD prerequisite; public DNS validation and socket pinning; explicit HTTP/1.1 ALPN; bounded 30-second network operation, four redirects, 10 MB wire and decoded bodies, 60,000 characters. Redirect destinations are checked before requests. HTTPS-only and credential-query guards remain intact. HTML main/article extraction follows the actual StratSight implementation, without substituting metadata for an article. Supported PDF, DOCX, PPTX, TXT, MD and CSV use existing bounded document extraction.
- Stream-limit rejection is settled before destroying the stream. A real Node IncomingMessage regression covers both oversized wire bodies and gzip expansion: synchronous `aborted` cannot replace the terminal 413 with a recoverable error.
- `source-retrieval/service.ts`, `contracts.ts`, `url.ts`: direct retrieval shares the existing durable reservation, request identity, checkpoint and uncertainty guard. Direct success has an empty browser-attempt list. Only recoverable restriction/network/unreadable results enter existing governed Notte→rtrvr recovery. Unsafe, oversized and unsupported sources do not dispatch browsers. Existing raw-browser provenance checks are unchanged.
- `intake/handler.ts` and `SourceInput.tsx`: actual source text/provenance reaches contentSource and supportingMaterial; status distinguishes direct extraction and browser recovery. The per-URL request map is updated synchronously, retaining uncertain identities and excluding stale responses.
- `ai.ts`: source-review output bounds now match the response validator. Only allowlisted status categories and schema field paths are persisted on failure; raw provider bodies, generated values, headers and credentials are not logged. Configured model selection and zero SDK retries remain unchanged.
- `intake/store.ts`, `contracts.ts`, `prefill-contracts.ts`, `service.ts`: only source-review cache identity includes server-controlled response/method contract v3. New records store that version. Exact old IDs recover with their original hash/version. Running, completed and indeterminate same-version operations deduplicate; a changed request ID alone cannot replay them. Mission/review/prompt receipt snapshots and qualification semantics are unchanged. The substantive v3 bounds revision names the reviewed v2 failure key in mandatory learning; unrelated/future failures remain subject to the existing gate.

## Historical review diagnosis and no-replay boundary

Original review `248bfc2c-408f-4e31-a7da-92c3ca8aadcb` and cognitive run `ed1e0742-344b-4d33-89b2-2adcb8116c99` were inspected, not replayed, deleted or relabeled. The run failed in 14.639 seconds and retained only a generic provider error. The earlier server log did not survive the sandbox restart, so its precise provider response cannot be reconstructed; this was not diagnosed as a 90-second timeout or unreadable URL.

An initial revised full-source request correctly returned the old cached unknown result without calling the model. A separately identified excerpt diagnostic completed successfully (`fd00b8d5-2eee-4ef0-b95b-88a33e18e237`); it was not represented as full-article success. Following explicit authorization for version-aware reservations, exactly one new full-CBS v3 review was dispatched and completed. Old operation IDs remain read-only history.

## Verification

- Main serialized suite: **249 passed**, zero failed.
- Separate chat/intake parity suites: **12 passed**, zero failed. Total: **261 tests**.
- Focused cases include GET without any HEAD prerequisite, public DNS/private redirects, unsupported/oversized bodies, real stream/decompression limits, no-tool direct success, durable direct replay, governed fallback, uncertain stop, actual browser provenance, legacy-ID recovery, concurrent v3 single generation, unchanged-method no-replay, human blanks/edits, source identity and downstream receipt retention.
- After recovery onto the refreshed baseline: **64 relevant AI/intake/retrieval/chat/parity tests passed**; changed-file lint and patch whitespace checks passed. TypeScript still reports only the same four platform diagnostics.
- Changed-file ESLint: passed.
- TypeScript: no changed-file diagnostics. Four pre-existing platform diagnostics remain in Google/Teable auth callbacks, `lib/auth.ts`, and `lib/credentials.ts`.
- Local desktop (1440px) and mobile (390px) UI replay of the real completed artifacts: one retrieval, one review, complete source retention, displayed direct status and summary, no overflow or runtime errors; all app mutations intercepted. The subsequent independent live browser verification above supersedes controlled-only coverage for summary/autofill.
- Production build: **not verified**. `pnpm build` reached “Creating an optimized production build ...” before the infrastructure restarted into sandbox `bd774af8-142e-42b6-9d2a-8f44941e7304`. No completion result or exit file survived. It was not retried, and no production-build success is claimed.

## Recovery and saved handoff

The verified repair was checkpointed in `8f356f8` before the production build. The restart replaced the repository with baseline `5659a88` (following Mission Tool Map merge `c22dce4`), without the checkpoint object. Its exact scoped write/edit payloads were recovered from the durable session and reapplied only where the original text matched, preserving the refreshed baseline. The Combatant Media description was already present in the refreshed schema. No live model, provider, mission or workspace operation was repeated after this recovery. The final replacement commit and receipt supersede the inaccessible local checkpoint.

No new app, operational tables, deployment, provider-account changes, credential changes, PR merges or mission execution were performed.

## Separate Scope 1 instruction save

The supplied Combatant Media standing instructions are preserved verbatim in `docs/combatant-media-standing-instructions.md`. The full text was rejected by the table-description endpoint; the convenience table-update command reported an update that was absent on readback. A shorter description linking to the full document and recording the Scope 1-only restriction was then saved through the supported description endpoint and verified on readback. The schema and Teable guide reflect that final stored description.

No Rival Ads API, prepare-monitors, sync, review or routine activation was called. Monitor ID, Page Check and Ad Activity were not written. Scope 2 and the separate account-change decision remain pending.
