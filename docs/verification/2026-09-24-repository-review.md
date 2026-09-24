# TraceGrid repository review and application checks

Reviewed on 2026-09-24 for app `appbZgHbvZ5bQ0pmIeb`.

The active repository is [qlconsulting/tracegrid_app](https://github.com/qlconsulting/tracegrid_app). At the start of this review, all 317 tracked files matched GitHub `main` exactly: commit `03908531b3bf13c451a8bae37818949e56c6ed13`, tree `aa4f46ab762f0853c710ad4e225ec4588ef77d49`. This included the grounded request workspace, mission lifecycle/history, locked governance, journal-head recovery, and relocated mission skills. The similarly named `qlconsulting/tracegrid` is an older repository.

## Reconciled updates

| Source | Reviewed revision | Captured changes |
| --- | --- | --- |
| [PR #2](https://github.com/qlconsulting/tracegrid_app/pull/2) | `4f094175a38f96dbcc25cde814b678978cd5776f` | Explicit Netlify variable-name sync, catalog-only connections, administrator checks, and no automatic grants |
| [PR #3](https://github.com/qlconsulting/tracegrid_app/pull/3) | `712126da0136adde1124fe58829adf2bcde88fd9` | Search1API, Rival Ads, AnyToSpeech, rtrvr/Notte/Creator Insights documentation, and prepared worker routes |

Both requests were drafts when first inspected and had no check runs or status contexts. During verification, the owner merged PR #2 into `main` as `6c38487870b100831c3f113f559595405843f090` and marked PR #3 ready. Its source revision stayed unchanged. The final reconciliation uses the newer main commit and the reviewed PR #3 head as parents, preserving both histories.

Review corrections:

- Allowed the reviewed Rival Ads `PUT` route through the signed worker envelope. Unrelated MCP operations still reject `PUT`.
- Replaced unsupported regex keywords in Rival Ads input schemas with bounded string lengths. The runtime adapter still validates record path segments, and the worker checks IDs and region letters. All 24 declared operations were exercised through the real adapter and signed transport with a controlled provider response.
- Omitted report-link password arguments, which conflict with the existing prohibition on credentials in tool arguments.
- Made Netlify sync disclose unavailable shared-variable metadata instead of claiming complete coverage.
- Corrected the provider action union's TypeScript narrowing.
- Fixed a live-browser-discovered intake bug: changing from pasted text to a public URL cleared the newly entered retrieval request. The new URL/request ID now survives; ordinary source-text edits still discard stale retrieval metadata and provenance.

## Automated and browser results

| Check | Result |
| --- | --- |
| `pnpm test:tracegrid` | **209 passed**, zero failed or skipped |
| `pnpm build` | Passed |
| `pnpm lint` | Zero errors; one pre-existing platform-generated warning |
| `pnpm exec tsc --noEmit` | Four pre-existing platform errors; no application errors added |
| Live authenticated API reads | Seven of seven returned HTTP 200 |
| Live screen navigation | Ten of ten returned HTTP 200, no browser runtime errors or desktop overflow |
| Live Admin mobile layout | No horizontal overflow at 390 px |
| Live foundation inspection/download | Five original documents matched their recorded SHA256 and local bytes; downloaded original matched exactly; anonymous request denied with HTTP 307 |
| Controlled mission-skills browser check | Existing selections, save/reload, location under Integrations, and active-mission locking passed on desktop/mobile |
| Controlled integration-sync browser check | All 14 catalog entries rendered; partial-metadata warning and unverified connection status passed on desktop/mobile |
| Controlled intake browser check | Text, URL, file, edited supporting material, human overrides/clears, stale-response rejection, objective adoption, prompt artifacts, save/reload, and mobile layout passed |

Live API checks covered `/api/workspace`, `/api/runtime?view=registry`, `/api/missions`, `/api/persistence`, `/api/conductor-foundation`, `/api/provider-integrations`, and workspace history. Live navigation covered Dashboard, Missions, Collection, Agents, Live Feed, Validation, Evidence, Entities, Reports, and Admin. Authentication used the existing development sign-in flow; this does not verify Google/Teable OAuth redirects.

The live registry returned revision 178 with 10 saved connections, 77 tool contracts, and zero permanent grants. The source catalog now offers 14 provider entries. Workspace, mission, and history reads succeeded; persistence status reported no pending reconciliation candidates. These reads do not prove a new durable write.

Concurrent browser/lint verification exceeded sandbox memory and temporarily stopped Preview. Preview recovered automatically. Remaining checks were run sequentially. The intake browser check subsequently exposed the real URL-switching defect described above; it passed after the correction.

The four existing TypeScript errors are:

- `app/auth/google/callback/route.ts:21`: success/error union narrowing.
- `app/auth/teable/callback/route.ts:21`: success/error union narrowing.
- `lib/auth.ts:148`: `Uint8Array<ArrayBufferLike>` versus `BufferSource`.
- `lib/credentials.ts:120`: incompatible error-object shape.

## Verification boundaries and deployment

No live mission, paid provider collection, model generation, Netlify sync, new credential, grant, or operational record was created by these checks. The browser mutation scenarios used controlled responses; they verify the interface and do not establish live provider or AI success. Existing history was read without replaying operations.

Search1API, Rival Ads, and AnyToSpeech worker changes are captured as source, but require a separate deployment to the existing strats-sight worker and authenticated checks before live use. This review did not publish either app or deploy Netlify. Full collection → validation → consolidation → independent QA remains unverified.

Persistence remains Teable cloud with process-memory retention for pending failed commits. No persistent local recovery directory or Cloudfilt integration was configured.
