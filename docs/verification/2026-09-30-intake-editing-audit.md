# Mission intake editing and recovery audit — 2026-09-30

The owner authorized reviewing persistent mission intake issues and repairing governed behavior that slows or inhibits intake. This change repairs four reproduced defects. Application OAuth and login work belongs to Cursor under the owner's subsequent instruction and is excluded from this repair.

## Findings and repairs

| Finding | Reproduction | Result after repair |
| --- | --- | --- |
| Direct Entry removed whitespace during typing | Type `Seattle Transit ` character by character in source-material mode. The field became `SeattleTransit`; Enter was also stripped. | The editable draft retains spaces and newlines. A separate normalized copy supplies bounded source review. Existing passage and schema limits remain. |
| Reselecting the active source tab discarded extraction | Start a URL read or file extraction, click its already selected tab, then return the response. The request finished but its sequence ticket had been invalidated, so the source never appeared. | Unchanged source selections are no-ops. The original extraction can complete. Actual source replacement or file removal still rejects a late result. |
| Completed prompt reviews were misclassified as uncertain | Return a completed prompt/optimization review with valid qualification, `ready:false`, clarifications, and no prompt. The client required a prompt artifact and rejected the valid result. | The UI shows the missing context. Valid completed reviews are reused; an actual ready prompt response still requires both qualification and a valid artifact. Malformed responses and unknown outcomes keep their original identity for reconciliation. |
| Automatic prefill invalidated explicit review | Begin prompt generation immediately after editing the objective and delay the review response beyond the 150 ms local prefill timer. Automatic suggestions changed the fingerprint, producing “Your inputs changed during review” without a further human edit. | Local prefill pauses during explicit review, prompt generation and optimization. Human edits remain available and existing late-edit checks preserve them. |

The source-tab and typing defects were reproduced at both 1440 px and 390 px. The response-contract tests also exposed that a complete prompt artifact previously passed client validation without qualification; the client now validates both parts.

## Verification

- Before repair, all eight initial browser cases failed at the specific expected behavior. The separately controlled prefill race also failed in both viewports.
- After repair, **14 new browser scenarios pass**: typing; active URL/file tab selection; replacement URL and removed file fencing; incomplete prompt clarification and reuse; and the forced prefill timing race, each on desktop and mobile.
- **Six existing browser scenarios pass**, covering confirmed failure retry, uncertain-response reconciliation, denied-source recovery, preserved human edits, and no collection. These were rerun after preserving the incoming styling changes.
- **193 automated checks pass**, covering intake, native sources, long references, qualification, prompt/refinement, recovery, submission, account isolation, session workspaces and governance.
- Final governance verification: **38/38 pass** after updating the scoped approval ledger and ingestion fingerprint.
- Changed-file ESLint: zero errors and zero warnings.
- TypeScript is not clean: **23 existing diagnostic locations/codes remain, with none added or resolved** relative to the saved baseline. The final comparison was repeated after incoming source reconciliation.
- Browser verification uses the actual intake components and isolated services/journals with controlled replies. No paid model calls, live external source retrieval, provider dispatch or production mission creation was used to prove these fixes.

## Source preservation and governance

The changes are based on `046616f43241e9c20452649197ea6cbd327335c8`, preserving merged PR #91 styling and PR #92 governance/configuration restoration. The existing table documentation, empty-success response handling and research/model tracing configuration remain intact. The current schema and incoming interface changes are retained. Authentication files are unchanged from that base.

The owner-authorized ingestion ledger and fingerprint cover the scoped repair. Native retrieval remains limited to one selected public URL and its durable reservation. Unknown billed operations are not replayed. Deferred learning, human overrides, account ownership, standard/manual mission configuration, immutable generated outputs and separate collection-plan acceptance remain enforced.

## Remaining limitations and potential delays

- Background model reviews remain asynchronous. An explicit optimization request can wait behind an already running automatic review in the existing client queue. This audit did not measure live model latency or change generation deadlines, reservations, or concurrency.
- External websites can still deny access. The verified recovery flow retains the URL and allows pasted source text or an explicit decision to continue without the unread source; it does not establish successful access to a blocked website.
- Native extraction and model failures still require the existing saved-operation checks. The repair distinguishes missing context from uncertainty; it does not classify an unknown provider outcome as successful.
- The existing TypeScript diagnostics remain separate maintenance work.
- No production publication was performed for this intake request. Passing controlled checks is not a claim of successful live production intake or sign-in.

Evidence is saved under `/home/agent/workspace/outputs/`: `intake-editing-before.log`, `intake-validation-before.log`, `intake-prefill-race-before.log`, `intake-editing-after.log`, `intake-audit-existing-browser.log`, `intake-audit-regressions.log`, `intake-audit-governance-final.log`, `intake-audit-lint.log`, and `intake-audit-type-comparison.json`.
