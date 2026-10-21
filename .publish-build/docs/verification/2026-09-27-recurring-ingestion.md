# Recurring ingestion and long-source repair — 2026-09-27

## Confirmed cause

The owner's screenshot showed the CBS live-update URL rejected with a document-size message before any retrieval agent ran. Read-only reconstruction of runtime revision 708 (validated journal manifest and part hashes) confirmed request `f56f0ac0-c03d-43b4-83b0-52e2f218683b` was blocked with `The source exceeds 60,000 characters; no content was truncated.` The source was:

https://www.cbsnews.com/live-updates/iran-war-us-trump-strait-of-hormuz-7-day-proposal/

An actual public GET returned HTTP 200 and 1,017,655 bytes. The problem was not website access or the 10 MB transfer limit. The HTML extractor preferred the larger page body over Readability's article and rejected the result at 60,000 characters. That same cap appeared independently in source contracts, file/direct-text extraction, editable drafts and the automatic-review effect. Request and workspace limits could also reject a successfully extracted larger source downstream.

The same snapshot contained completed source reviews with five cues and usable name/description/keyword/target suggestions. It also showed a separate cues failure: `Intake review returned an invalid response schema (root)`, key `c35d685fa30ff584e1374dae0e98ba7af52ce6129e2f7012c3b9fcdc9bc1e18e`. The old diagnostic did not preserve the offending key, so this record does not establish its exact response shape. The subsequent learning block was confirmed; learning history has not been cleared or bypassed.

## Changes

- Prefer the readable article over surrounding page text. Preserve its article text, source URL, retrieval metadata and bounded cited links.
- Share a 200,000-character source budget across extracted sources, mission contracts, draft text and automatic review. Apply an additional 240,000-byte UTF-8 budget to extracted model context so dense multilingual text does not defeat the character limit.
- Keep complete extracted text within that budget. For larger references, preserve exact bounded passages from the beginning, middle and end, recording source character ranges and retained/original counts. Mark omissions in the text and display a partial-coverage notice. No summary or invented text replaces the source.
- Apply this handling to URL/browser retrieval, PDF/DOCX/PPTX/TXT/MD/CSV extraction and pasted text. Clearly disclose partial coverage to source and intake generation. A selected-passage review is not represented as analysis of omitted content.
- Align authenticated browser intake, workspace and mission request limits at 4 MiB with streaming bounds. The separately signed machine route keeps its original 512,000-byte limit.
- Retain the file upload/decompression, archive, PDF page, URL/DNS, redirect, provider-contract, permission and uncertainty protections. Restricted sources still need a readable authorized copy; scans/images/audio/video without text still need OCR or a transcript. Universal source access or factual certainty is not claimed.
- Improve errors: distinguish file-size limits, historical saved size rejections, inaccessible pages, missing OCR and unreadable/encrypted documents. Provide a direct switch to pasted source text.
- Intake response adapter `nested-suggestions/2` discards only server-derived readiness/count/missing/clarification fields before strict grounding, explicitly prohibits model generation of those fields, and retains unambiguous suggestion relocation. Unknown keys, conflicting copies and invalid/ungrounded substantive values remain rejected. Safe schema diagnostics now include issue codes and allowlisted root-field categories without model values or arbitrary keys.
- The method revision addresses only the reviewed historical cues keys and describes both the response-contract handling and missing diagnostics, without claiming the exact opaque historical root cause. New unrelated failures still block. Confirmed blocked retries and uncertain same-ID recovery remain unchanged.
- Restored the previously published sign-in callbacks and owner-governance notice after the platform regenerated them on restart. No locked formulas, grounding gates, hashes or approval ledgers changed.

## Verification

- **403 tests across 43 files passed**, combining the TraceGrid and mission-review suites plus session workspaces, actual OAuth callbacks, mission submission and GRIDICON locks. All four governance lock suites passed.
- All six document formats were exercised with real parseable test documents exceeding the former 60,000-character limit. Exact passage coverage, UTF-8/surrogate boundaries, request byte limits, grounding, manual edits and deliberate clears were tested.
- **Three Chromium component groups passed**, using the actual `GroundedRequest` and `SourceInput` components with controlled workspace/API dependencies: long URL, file upload and oversized pasted text. Automatic source review, grounded field filling, explicit partial coverage, retained draft content and human-owned title were verified. No production mission or external collection was started.
- The post-restart managed Preview served a production-mode build without developer sign-in. Native-Preview browser tests could not enter the workspace. The isolated component harness runs without a replacement server or authentication changes; it is not an authenticated production end-to-end claim.
- Scoped ESLint passed on all 26 changed code/test files; whitespace checks passed. TypeScript reports the same **28 existing diagnostics** in credentials, GRIDICON, governed grounding/prefill and older gauge/handoff tests; none are in changed files. Full-project typecheck is not claimed clean.
- Final actual CBS retrieval at **2026-09-27T20:21:49.735Z** returned **58,728 characters**, including bounded cited links, with complete extracted coverage and no browser-provider fallback.
- Before the sandbox restart, an isolated real credit-model check using actual agent configuration, connected capability inventory and integrity-checked learning read the CBS source. Source analysis completed with **five grounded descriptors** and suggestions for **name, description, keywords and search targets**. A separate cues check returned a non-ready result rather than inventing missing intent. No production learning, intake operation, evidence or mission was written. Temporary live-model artifacts were lost in the restart; final retrieval, unit tests and controlled browser verification were rerun after restoration.

The source repair is committed for review. This request did not include a new publication command; the repair has not been published as part of this verification. A saved historical blocked retrieval remains historical: use **Retry source retrieval** after deployment to create a new attempt with the repaired reader. Uncertain requests retain their existing IDs.
