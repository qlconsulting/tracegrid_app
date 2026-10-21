# Fresh end-to-end test prerequisite — 26 September 2026

The user requested a new test from mission receipt through execution and explicitly authorized publication and activation of the journal repair. Version 79 was published successfully. The format marker is now enabled, the old Apollo run is preserved as Escalated, and a fresh CDC source receipt is saved at journal revision 494. No fresh conductor mission has been submitted. The latest GitHub update request is blocked on newer code becoming available through the managed main-branch sync.

## Prepared repair

- Legacy plain JSON and `gz:` snapshots remain readable.
- New snapshots still use the existing one-cell encoding when they fit.
- Larger snapshots use `chunks-v1:` manifests and immutable `runtime-part:<commitId>:<revision>:<index>` rows in the existing Runtime table. Each part is at most 240,000 characters, below the 262,142-character cell bound.
- Lengths, per-part SHA-256 digests, a whole-payload digest, commit identity and revision are verified. Parts are read back before the manifest is committed. Missing, corrupt, duplicate or foreign parts fail closed.
- Head and completion queries exclude part rows and rollout metadata. Completion history reads both representations. Failed partial writes do not advance the head; retries use the same immutable part keys. CAS retries at a new revision get different part keys.
- Decoded snapshot size remains bounded to 12 MiB. There is no data deletion, history pruning, provider/model retry or new credential requirement.
- Large writes require the controlled rollout marker. After version 79 succeeded, exactly one marker was created and verified: `journal-format:chunks-v1` / `reader-v1-enabled`.

## Verification completed before publication approval

- 33 storage, chunk, concurrency, recovery and lifecycle tests passed (`pnpm test:journal`).
- 112 mission-review/ingestion/acceptance tests passed.
- GRIDICON lock: 2 passed; VADER: 3 passed. No governed file or frozen hash changed.
- Scoped ESLint passed. TypeScript reported only the existing platform and incoming GRIDICON diagnostics; no new journal diagnostic was introduced. A clean full build is not claimed.
- Offline reconstruction using the actual revision 491 snapshot plus its already-successful a7 definition produced two parts of 240,000 and 27,335 characters, with a 361-character manifest. Reassembled JSON was byte-identical. This check made no database write.
- Version 77 was the pre-rollout observation. Version 79 subsequently deployed successfully at `https://appbzghbvz5bq0pmieb.teable.app` with explicit owner authorization.

## Live rollout and preserved test receipts

The owner selected **Publish and start test**. Compatible reader version 79 deployed successfully before the format marker was created. A later SQL read verified exactly one marker with the expected state; metadata did not advance the runtime head.

The process-memory checkpoint was no longer present. Inspection verified all seven old Apollo cognitive receipts as succeeded, no provider tasks or invocations, no pending persistence, and an expired settled operation. The supported authenticated `reconcile` action closed the run at `2026-09-26T03:30:24.554Z` as **Escalated**. Revision 492 saved the closure; workspace revision 14 is empty and has no active mission. The original acceptance digest and all seven successful receipts remain readable. a7 output remains durable in diagnostics, but was never applied or regenerated. This is incomplete execution preserved honestly, not mission completion.

A fresh civilian public-source benchmark received CDC's **About Handwashing** from `https://www.cdc.gov/clean-hands/about/index.html`:

- Receipt request: `6192fd87-f31b-4b50-a22c-3eed15bb45a6`.
- HTTP 200, 4,102 extracted characters, direct public-page retrieval, zero browser-provider attempts.
- Revision 493 reserved the retrieval; revision 494 saved its successful outcome.
- Revision 494 has a 361-character `chunks-v1:` manifest and two immutable parts of 240,000 and 24,051 characters. Each part is below the cell bound.
- A subsequent authenticated app read opened the chunked head successfully, returned the preserved old run and acceptance, verified all seven old successful receipts, and reported zero pending writes. This is live persistence proof beyond the earlier offline test.

The intended next test is a bounded factual summary of CDC handwashing guidance, with exact source quotes and links, an explicit single-institution limitation, no patient-specific advice, and no defense/country context. Its scope and budget must be saved in the draft before planning; no plan or collection authorization exists yet. Reuse the saved receipt instead of fetching the page again.

## GitHub update boundary

The later user request was to pull the latest GitHub updates. The linked repository is `qlconsulting/tracegrid_app`, branch `main`. The latest saved app snapshot downloaded through the supported platform command contains 505 files and matches current app code; its only tracked content difference is generated `teable.md` context. `axiom-forge/`, `lib/tracegrid/conductor/axiom-organic.ts`, and the civilian/diversified mission harness files are absent. Local history at inspection was `96a9579` over `3580f66`.

The supplied briefing describes PRs 49–53 as an open stack and explicitly prohibits merging them from that briefing. It limits intended AxiomForge execution to the in-process final prompt/agent generators. Current code still uses the remote client, so no new model/generator work was invoked after reading the briefing. The briefing is not evidence that its branch changes have landed in the running app.

No manual GitHub app-sync endpoint or command is exposed in the session's supported CLI/API catalogue. Downloading app source is a read-only snapshot operation, not a GitHub pull; fresh remote PR merge status was not verified. No separate GitHub connector, clone, remote, push, or PR merge was used. Resume after the managed main-branch sync delivers the intended code, then inspect it before continuing from the saved source receipt.

The new test still requires actual intake review, a2 planning, a1 review, exact owner plan acceptance, any task-bound tool approvals, collection, validation/extraction, independent QA, Conductor report acceptance, and final persistence. None of those later stages is claimed complete.

Once chunked snapshots exist, rollback must retain the compatible reader; a legacy-only release cannot read them.
