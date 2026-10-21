# Recent-change preservation after GitHub import — 2026-10-14

The platform reports the current app as **Synced from GitHub: Merge pull request #143 from qlconsulting/claude/intake-request-wording**. The imported workspace baseline is `19f324807751c8cda67bc04ae1fb21808926de9a`.

Compared the 28 files comprising the source-review display repair (`137e62b`), dashboard source/category/run-time repair (`6367283`), and globe presentation additions (`8ec5318`) against their completed state at `8ec53181ba152e65423e91dced42b5e73934bd10`:

- 27 files are byte-for-byte identical; no feature file is missing.
- `components/tracegrid/GroundedRequest.tsx` contains the incoming request-wording and prompt/source-review sequencing improvements. It retains the `SourceReviewEvidence` import and rendering. Those incoming changes were preserved.
- The globe colors, legend, pulses, numbered hotspot rings, live source feed, filtering, source links, recorded run times, current-session isolation and source-review evidence remain present.

Two gzip files in the imported baseline were invalid. Each damaged file was verified to equal the valid `8ec5318` bytes decoded as UTF-8 with replacement characters and then encoded again. This establishes text-conversion damage rather than a changed archive. Damaged copies were retained outside the repository; only the original binary bytes were restored:

| File | Restored bytes | SHA-256 |
| --- | ---: | --- |
| `src/mission_router/lexicon/english-words.txt.gz` | 192412 | `2af26282d9f8c133d455ead24d3f9f1cc15fc365c46dbf16b82f27cd56f8e12c` |
| `vendor/writing-studio-original.tar.gz` | 764404 | `6b670af8d4f1ac0fa984b6681cdf64840d568fcff94362c7de54ac2a539c4bec` |

## Verification

- All 66 dashboard, globe presentation, source-review evidence and intake-follow-up tests passed.
- Broader Writing Studio checks: 14/15 passed. The original-component parity assertion differs at `document-branding-controls.tsx` because the current component retains the dark/white-page presentation additions. The same assertion mismatch was reproduced from the original archive, component, importer, presentation transform and manifest at `8ec5318`. It is not introduced by this restoration; the existing appearance is preserved for a separate follow-up.
- Actual WebGL desktop/mobile checks passed, including reduced motion, live arrivals, fixed camera, hotspot counts, filters and blank-session cleanup.
- Existing desktop/mobile dashboard source-link, run-time, popup, keyboard and stale-selection checks passed.
- Source-review evidence browser checks: 14/14 passed.
- Incoming PR143 prompt/source-review browser checks: 4/4 passed.
- Both restored archives decompress successfully; `git diff --check` passed.

Only the two binary restorations and this verification record are new changes. Incoming source, governance, schema and platform configuration changes are retained. No deployment or publishing build was run. The repository uses the active managed GitHub link to `qlconsulting/tracegrid_app`, branch `main`; the available CLI/API catalogue exposes no independent outbound synchronization receipt or manual sync operation.
