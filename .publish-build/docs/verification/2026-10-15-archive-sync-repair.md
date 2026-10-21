# Archive preservation across managed source synchronization

Verified 2026-10-15 UTC. This repair follows the owner's explicit request to fix recurring lexicon and Writing Studio archive corruption.

## Cause and preserved originals

Both incoming gzip files exactly equaled the verified original bytes decoded as UTF-8 with replacement and then encoded as UTF-8. The originals were recovered from Git revision `300f77a`; they were not recompressed or reconstructed.

| Original input | Original bytes | Original SHA-256 |
| --- | ---: | --- |
| `src/mission_router/lexicon/english-words.txt.gz` | 192,412 | `2af26282d9f8c133d455ead24d3f9f1cc15fc365c46dbf16b82f27cd56f8e12c` |
| `vendor/writing-studio-original.tar.gz` | 764,404 | `6b670af8d4f1ac0fa984b6681cdf64840d568fcff94362c7de54ac2a539c4bec` |

The tracked representations now append `.base64` to those paths. Both are ASCII, retain the exact gzip bytes, and have encoded and decoded checksums in `data/research-archives.json`. The decoded gzip files are ignored local artifacts, removed from tracked source. The existing sixteen research archive entries are unchanged.

## Loading and recovery

- `scripts/restore-research-data.mjs` supports the existing Brotli/base64 entries and the two base64-only source archives. The non-data path allowance is restricted to these two named archive targets.
- Installation and `pnpm data:restore` restore missing inputs. The build's existing restoration hook remains unchanged.
- Restoration can also repair the exact known UTF-8 transformation of either source gzip. It checks the archived original and the current damaged bytes before replacing the file atomically. Any other local difference stops restoration and preserves the local file.
- Python reads and verifies the tracked dictionary representation directly using its standard library. A clean checkout does not need a Node installation step to load the dictionary. Word selection, privacy filters and learning policy are unchanged.
- The Writing Studio test reads the verified original archive directly through `readArchivedInput()`, then passes its bytes to tar. It no longer depends on a materialized gzip file.
- `pnpm data:pack` retains both source archive entries, validates their gzip streams, and preserves their exact compressed bytes. It does not regenerate the original gzip streams.
- The restoration helper re-adds missing ignore rules if the platform regenerates the scaffold `.gitignore`.

## Verification

- Archive suite: **10 passed**. Covers exact restoration, idempotence, regenerated ignore rules, local-edit preservation, damaged encodings, path restrictions, JSON/UTF-8 round trips, automatic repair of the known corruption, and every original source checksum recorded in the Writing Studio import manifest.
- Lexicon and integrity suites: **82 passed**, including three new tests for direct dictionary loading and checksum rejection.
- Writing Studio behavior checks: **13 passed**, covering document revisions, exports, owner-isolated storage, failed writes, concurrency, image settings, credits and audited transport. The two existing parity assertions were excluded from this focused run after reproducing both on the unchanged baseline.
- ESLint passed for the changed JavaScript/TypeScript files. JavaScript syntax and `git diff --check` passed.
- A separate checkout was exported from the staged Git index with **55 tracked files** and no decoded gzip files. All **18 encoded archives** survived a JSON/UTF-8 round trip. Python loaded **61,719 words before installation**. The restorer created all 18 original inputs, every original checksum matched, repacking retained all 18 entries and both new source entries exactly, and a second restore created or repaired zero files. This ran offline without project dependencies or a deployment build.

Commands used for focused checks:

```sh
node --test tests/research-archives.test.mjs
PYTHONPATH=src python3 -m unittest mission_router.tests.test_lexicon_archive mission_router.tests.test_lexicon mission_router.tests.test_integrity
node --conditions=react-server --import tsx --test --test-skip-pattern='^(all copied editor components|document parsing, appearance, picture)' tests/tracegrid-writing-studio.test.ts
pnpm exec eslint scripts/restore-research-data.mjs scripts/pack-research-data.mjs tests/research-archives.test.mjs tests/tracegrid-writing-studio.test.ts
node --check scripts/pack-research-data.mjs
git diff --check
```

## Existing failures kept separate

The complete Python suite ran 111 tests: 104 passed, four skipped and three registry/policy assertions failed. The same three failures reproduced with the unchanged `HEAD` dictionary loader and the verified original gzip: the expected finance-agent assignment of `sec-edgar-xbrlkit`, the conductor server count (76 versus expected 75), and the registry server count (77 versus expected 76). These are tracked separately in task #98; routing was not changed.

The complete Writing Studio suite ran 15 tests: 13 passed and two reference-parity assertions failed for `components/document-branding-controls.tsx` and `lib/writing-report.ts`. An unchanged copy of the `HEAD` test reproduced both failures. Task #91 tracks reconciliation with the owner's styling and incoming report-standard changes. No application styling or report code was reverted.

## Scope and synchronization evidence

Before editing, a fresh managed-source read confirmed version 251, imported from GitHub PR #146 (`report-standard-lock`), with all 84 selected incoming/preserved paths matching the workspace at `d4a522a7e29219c58af6d348a54b0094d833d897`.

The repair changes archive storage, loading, restoration, associated tests and provenance documentation. Incoming Information Domain/report work and dashboard/globe/source-review application code remain unchanged. No schemas, protected governance behavior, provider routing, schedules, listeners or deployment settings were changed. No publishing build was run.

The offline round-trip and checkout checks establish the storage repair. They do not establish independent GitHub remote HEAD equality or acknowledge a subsequent managed outbound sync; that remains separate under task #74.

Detailed local evidence is under `/home/agent/workspace/outputs/`: `archive-storage-tests-20261015.log`, `archive-lexicon-focused-20261015.log`, `archive-studio-focused-20261015.log`, `archive-router-baseline-20261015.log`, `archive-studio-baseline-20261015.log`, and `archive-clean-checkout-20261015.json`.
