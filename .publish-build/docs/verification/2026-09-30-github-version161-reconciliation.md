# Preserve version 161 while reconciling GitHub main

Date: 2026-09-30.

## Required sources

- Saved Axiom Forge app version 161: `b00d23c794a002d1bc7b1be8b2a9c678564dba29`.
- Verified GitHub main: `8c5be913e5d2d7e65e3691d2854767224fb1290c`.
- Last shared source used for the three-way comparison: `68638794b573f34316c77cee8cd79caab31c8aae`.

GitHub's comparison confirmed four incoming commits and eight changed files. Read-only fetch obtained the current main and its ancestry without adding a remote, changing GitHub references, or requesting credentials.

The combined source was computed by `git merge-tree --write-tree --merge-base=68638794b573f34316c77cee8cd79caab31c8aae b00d23c 8c5be91`. It merged without conflicts. The combined application tree before this verification document is `1d6ff84670a6ce33d4a15b6adc29fce53bcd3f4f`.

## Preservation proof

All 1,127 version 161 files remain. Of these, 1,119 are byte-for-byte unchanged. The only eight changed paths are precisely those introduced by the incoming GitHub commits. Seven exactly match GitHub main; `lib/tracegrid/conductor/service.ts` combines the new GRIDLOCK guidance/import ordering with version 161's manual specification interfaces.

Version 161's Conductor choice, complete manual wizard, step-two mission prefill, exact specialist inheritance except the three permitted sections, immutable accept/restart screen and per-agent output panels remain intact.

Verified GitHub blobs:

| Path | GitHub main blob | Combined source |
| --- | --- | --- |
| `app/auth/google/callback/route.ts` | `d54dd4b66c77f86860c7b25cdf25cc4479795a20` | Identical |
| `app/auth/teable/callback/route.ts` | `03c6e6ad0203704db8a5427ad607eacbe2b1f651` | Identical |
| `teable.md` | `dfefc06b96261b659ce309c39c31077175ebf9b5` | Same contents plus one version 161 mission-specification governance line |
| `axiom-forge/teable.md` | `1d88eec35a0b9581bfbc753f7c3be3783d0cd88c` | Same contents plus the same governance line |

`app/login/page.tsx` is unchanged and retains its `NEXT_PUBLIC_AUTH_PROVIDERS` parsing and Google button. No Netlify variables were modified.

## Verification

- Combined routing, manual specification, Conductor, plan review/revisions, organic generator and governance checks: **123/123 passed**.
- Original 10,000-mission GRIDLOCK coverage exercise: **10,000 completed; zero invariant violations**. The full report is preserved in durable outputs.
- TypeScript: **23 diagnostics, exactly matching version 161's diagnostic locations/codes; no new diagnostics**. The project-wide command remains nonzero because of this existing baseline.
- All four supplied GitHub blob IDs were checked against the fetched main tree. The login page is unchanged. The integrated application tree differs from version 161 only in the eight incoming paths, with no deletions.
- Tests used controlled/offline inputs; no mission provider research or paid model generation was run.

## Upload diagnosis and delivery boundary

Before this small verification document, the combined source contains 47,618,824 raw bytes across 1,127 files. No individual file exceeds 10 MB. Largest contributors include:

| File | Raw bytes |
| --- | ---: |
| `data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-4.br.base64` | 4,324,333 |
| `data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-5.br.base64` | 4,276,549 |
| `data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-2.br.base64` | 3,406,669 |
| `data/reference/doctrinal-references/dod-osint-strategy-2024-2028.pdf` | 3,338,602 |
| `data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-3.br.base64` | 3,290,045 |
| `data/models/all-MiniLM-L6-v2/model_quantized.onnx.part-1.br.base64` | 3,277,277 |

These figures diagnose payload size, not a newly observed upload error. No artifacts, models, publications or Axiom Forge files were removed. If the managed uploader sends the complete source in one request subject to the previously reported 10 MB limit, the platform must split the upload, reuse unchanged objects or use its Git transport.

The sandbox Git history is shallow at `e5b7d7424faf5982da7bb0433d51969e3ab806a5`; its original parent object `d6ab7c6677c159f10bea77bf7daf8198c28a7383` is not available locally. The platform must preserve/restore original ancestry from its managed Git storage if needed to transfer exact original commit identities. Do not rewrite or replace `b00d23c` to work around missing history.

A local merge and saved app version are not proof of GitHub delivery. The managed GitHub link is reported as `error`; the available app CLI/API does not expose its retry operation or detailed failure. The project rules prohibit a separate direct push. No `teable-sync` branch or conflict-comparison URL is assumed.

## Recovery artifacts

Durable outputs include `tracegrid-version161-history.bundle`, `tracegrid-version161-source.tar.gz`, `tracegrid-combined-source.tar.gz`, `github-version161-preservation-proof.json`, `github-sync-payload-sizes.json`, and the combined verification logs. These preserve the original work, merge inputs and upload diagnostics independently of sandbox regeneration.
