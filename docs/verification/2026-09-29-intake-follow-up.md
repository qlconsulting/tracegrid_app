# Intake follow-up verification — 2026-09-29

The follow-up repairs the intake failure reported with `image-20260928-184816.png`. The source baseline was `14ebf55`. This result is prepared in Preview; it has not been published.

## Approval

Quintin selected **“Approve all fixes (Recommended)”** on the Intake repair card. The exact proposed scope and boundaries are preserved in `docs/proposals/2026-09-29-intake-recovery-follow-up.md`. Matching intake, context, recovery and shared-governance ledgers record this approval. The previous qualified-launch A/B approval remains intact.

## Findings and remediation

### Expired reservation

An expired prompt generation remained running and blocked subsequent preparation:

- Intake request: `bf801f5d-25ae-4251-a1ce-69ad55d16224`.
- Cognitive run: `fdfa007f-da75-4568-bcf0-4011cccdffa4`.
- Started: `2026-09-29T00:13:07.517Z`; lease expired: `2026-09-29T00:16:07.517Z`.
- The existing administrator endpoint verified eligibility and released only this reservation at `2026-09-29T01:56:18.205Z`, returning HTTP 200.
- The original request now reports `indeterminate`, without a prompt, and explicitly records that its outcome is unconfirmed and was not replayed. No expired recovery candidates remained immediately afterward.

The retained records do not establish why the original process failed to settle its reservation. The existing deadline, grace period, administrator restriction, matching-operation check and late-result fence were not changed.

The UI now explains that editing the objective will not clear a stuck review. The administrator receives **Open intake recovery**, linking to the existing Admin section; other users receive administrator guidance. The misleading objective-edit button is hidden for this specific recovery condition.

### Missed cues in the reported question

The exact reported wording was:

> What are the latest updates surrounding the war in ukraine as of today?

Before the repair, deterministic readiness recognized an objective but counted only When (`latest`). It now recognizes three quoted cues:

| Cue | Value and supporting quote |
| --- | --- |
| What | `war in ukraine` |
| Where | `ukraine` |
| When | `today` |

Who and Why remain unknown. The original question is preserved. Relative timing creates no calendar dates. The same extraction supports immediate cue display, provisional topic/location suggestions and server qualification. It uses a bounded local geography vocabulary instead of treating arbitrary words after “in” as locations. Human edits and deliberate cue clears remain authoritative; source-only or generated wording cannot create human intent.

The deterministic method is now `grounded-intake/3`. Exact historical IDs remain readable under their original result. A new explicit prompt preparation may requalify a completed old attempt that produced no prompt; valid prompt artifacts and running/indeterminate operations retain their existing identity.

### Reference-accounting failures

Two recent reviews failed the complete-context reference validator:

- Cue preparation `0bbe0189-327d-482a-9489-d862ed5b1165`, cognitive run `a95e86d5-14ec-479f-b5d8-964483f81924`, failed method `d103d955cfb57f234a3fb5b26d75b39b0e8241085c10b8e43946780ec58e0eb1`.
- Source review `b38ae0e6-7364-499a-bca3-15dbf6276e90`, cognitive run `a7641429-16bc-4753-86bb-528f0c8ba039`, failed method `8a6c8950d86673b76d65b7d2569db836f2bae59368c687c4a9bb13f76a671698`.

The old generic error covered several conditions, including unknown or duplicate IDs, bad reasons, invalid uses, ineligible application and quotation/scope failures. Rejected payloads were not retained, so the exact historical subcondition cannot be established.

`qualified-references/2` now enumerates actual reference IDs and permissible uses in the model's output schema. Application requires bounded quotes; unrelated or unsupported references cannot select application. The index exposes allowed uses while retaining every original source passage in model context. Server validation still enforces full field/reference accounting, exact quotations, existing eligibility and mission scope. Safe diagnostic categories distinguish future rejection conditions without returning source text. Invalid responses are rejected, not repaired or automatically retried.

The revised methods explicitly address the two recorded failures and change the substantive procedure/contract. Historical failures remain stored and unchanged new failures still block. Existing source-review contract 10, intake-review contract 8 and `nested-suggestions/3` remain compatible; the added reference-accounting contract versions the actual changed generation procedure.

### Prompt preparation

An explicit prompt request uses current server-computed readiness when the human objective and at least three cues are already grounded. This avoids an otherwise redundant intake model call. The actual prompt generation retains mandatory own-agent learning, complete context accounting, app credits and all existing permissions.

A pending conversational turn still requires interpretation because it may revise or remove system-owned suggestions. A regression test caught the example **“Remove date limits.”** The final implementation handles both an unsent draft and a latest user message before deciding whether three cues remain. It cannot silently retain the removed dates or count them toward readiness.

## Final verification

| Verification | Result |
| --- | --- |
| Relevant unit/integration regression suite | **284 passed, 0 failed, 0 cancelled, 0 skipped**; 28,489.309122 ms |
| Governance | All eight locks passed, with approved hashes and ledgers |
| Prompt and recovery browser checks | **18 scenarios** at 1440px and 390px |
| Qualified launch browser checks | **8 scenarios**: deterministic preparation, accepted optimization, progressive concurrent chat, source adoption |
| Intake/collection conversation browser checks | **8 scenarios**: blank defaults, refinement, intake editing, separate plan acceptance |
| Changed TypeScript/TSX lint | **18 files passed** |
| Whitespace validation | `git diff --check` passed |
| Preview HTTP | `/login` returned HTTP 200 |
| Authenticated Preview | Recovery anchor and Missions intake visible; administrator registry HTTP 200; no expired candidates, browser errors or API mutations at `2026-09-29T02:59:50.129Z` |

The 34 browser scenarios use actual components and isolated services with controlled responses. They preserve original pending IDs, human edits and deliberate clears; require source-objective adoption and separate plan approval; and assert no collection or provider invocation. Earlier exploratory runs found the pending-conversation regression and a missing governance notice; those issues were corrected before the final passing suite. No result from a partial exploratory suite is substituted for this final verification.

The authenticated Preview check also confirmed that the active Conductor has no custom learning-method override that would replace the approved built-in revision.

### One real-model verification

A separate isolated source-review probe used the app's actual credit-backed model and complete saved own-agent learning:

- Verification ID: `e39e2b97-8d56-4ea2-aed4-74935177154f`.
- Started `2026-09-29T02:49:02.127Z`; finished `2026-09-29T02:49:28.244Z`.
- **26,117 ms**, exactly **one** model generation and **two** read-only storage queries.
- Read all **44 Conductor successes and 17 failures**, verifying record/method integrity.
- Included an eligible ferry-maintenance reference and an unrelated medical reference, both fully inventoried.
- Completed the current accounting/grounding contract and returned five grounded cues with name/description suggestions.
- **Zero missions, zero provider invocations and zero production verification writes.** The journal and the one resulting learning entry remained local to the isolated fixture. No production failure was removed or replaced.

Initial harness setup attempts stopped before any model or storage request. Only the successful probe above generated a model response; there was no automatic generation retry.

## Scope and limits

- The expired live reservation was recovered through the existing administrator endpoint. It was not a successful mission, recovered prompt or replay.
- The source-review probe demonstrates one real response under the revised contract; it does not establish that every future model response will be valid. Future malformed output remains fail-closed and diagnosable.
- The managed baseline had removed the previously approved owner-governance notice from `teable.md`. Only that demonstrated notice was restored; the integration guide's current table inventory was retained. OAuth callbacks matched the previous approved implementation and were not changed.
- Dashboard code/assets, optimizer formula/runtime fingerprint/proof files, GRIDICON scoring, tool authority, native scraping, learning storage and recovery authorization are unchanged.
- Full-project TypeScript/build verification is not claimed under the sandbox's memory limit.
- No public deployment was made by this request.

## Temporary evidence

Temporary files may disappear after a sandbox restart:

- `/tmp/intake-current-diagnosis.json`
- `/tmp/intake-question-before.json`, `/tmp/intake-question-after.json`
- `/tmp/intake-targeted-recovery.json`
- `/tmp/intake-reference-model-verification.json`
- `/tmp/intake-follow-up-preview-verification.json`
- `/tmp/intake-follow-up-regressions-final.log`
- `/tmp/intake-follow-up-browser-final.log`
- `/tmp/intake-follow-up-launch-browser.log`
- `/tmp/intake-follow-up-chat-browser.log`
- `/tmp/intake-follow-up-lint-final.log`

Browser storage-state files contain session credentials and must not be published or committed.
