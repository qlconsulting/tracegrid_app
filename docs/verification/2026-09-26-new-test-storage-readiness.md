# Fresh end-to-end test prerequisite — 26 September 2026

The user requested a new test from mission receipt through execution. The existing shared journal remains at revision 491 and cannot save the next normal snapshot within one long-text cell. No new mission has been submitted yet.

## Prepared repair

- Legacy plain JSON and `gz:` snapshots remain readable.
- New snapshots still use the existing one-cell encoding when they fit.
- Larger snapshots use `chunks-v1:` manifests and immutable `runtime-part:<commitId>:<revision>:<index>` rows in the existing Runtime table. Each part is at most 240,000 characters, below the 262,142-character cell bound.
- Lengths, per-part SHA-256 digests, a whole-payload digest, commit identity and revision are verified. Parts are read back before the manifest is committed. Missing, corrupt, duplicate or foreign parts fail closed.
- Head and completion queries exclude part rows and rollout metadata. Completion history reads both representations. Failed partial writes do not advance the head; retries use the same immutable part keys. CAS retries at a new revision get different part keys.
- Decoded snapshot size remains bounded to 12 MiB. There is no data deletion, history pruning, provider/model retry or new credential requirement.
- Large writes remain disabled until a controlled rollout marker exists. The marker is currently absent.

## Verification completed before publication approval

- 33 storage, chunk, concurrency, recovery and lifecycle tests passed (`pnpm test:journal`).
- 112 mission-review/ingestion/acceptance tests passed.
- GRIDICON lock: 2 passed; VADER: 3 passed. No governed file or frozen hash changed.
- Scoped ESLint passed. TypeScript reported only the existing platform and incoming GRIDICON diagnostics; no new journal diagnostic was introduced. A clean full build is not claimed.
- Offline reconstruction using the actual revision 491 snapshot plus its already-successful a7 definition produced two parts of 240,000 and 27,335 characters, with a 361-character manifest. Reassembled JSON was byte-identical. This check made no database write.
- Current published TraceGrid version observed: 77. The published URL is `https://appbzghbvz5bq0pmieb.teable.app`.

## Rollout boundary and continuation

Project instructions require explicit user authorization to publish. Preview and the published app share the journal, so writing a new-format snapshot before updating the published reader would break the published app. The repair is complete and reviewable, but activation waits for publication authorization.

After successful publication of this compatible reader:

1. Create the unique Runtime row with Commit Key `journal-format:chunks-v1`, State exactly `reader-v1-enabled`, Operation `journal-format-enabled`, and Entity Key identifying the approved reader release. It is not a `runtime:` commit and must not change the head revision.
2. Inspect current pending persistence and revision 491 before any further mutation. Reconcile the retained checkpoint if available and still based on the current head. If the Preview process lost that memory, the successful a7 output remains durable in diagnostic/cognitive receipt `5c7c8754-9f18-4171-9205-bbe50bf07fdd`; never generate it again.
3. The user requested a new test. Preserve and close the prior Apollo run through the authenticated lifecycle/reconciliation path once all recorded work is confirmed settled. Retain its accepted plan, successful outputs and limitations.
4. Start one new bounded public-source benchmark, verify contextual intake controls and persisted review, and reach the signed-in owner's plan-review gate. The new test request does not replace the prior requirement for explicit acceptance of the concrete plan. Continue through any exact-task approvals, source collection, validation, required analysis/extraction, independent QA and Conductor report acceptance.
5. Record actual outcomes. Do not equate test-suite success or a successful provider call with completed mission intelligence.

Once chunked snapshots exist, rollback must retain the compatible reader; a legacy-only release cannot read them.
