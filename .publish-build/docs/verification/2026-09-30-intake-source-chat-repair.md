# Intake source and chat repair — 2026-09-30

## Outcome

The approved intake repair is installed and saved with preserved collaborator changes. Live app-credit chat completed the user's Iran request, and live public-source review completed an accessible GovInfo document. The Times of Israel page still returns HTTP 403; its denial is now explained accurately, with pasted text/upload/link-retention recovery.

Quintin explicitly selected **“Approve complete repair (Recommended)”** for `docs/proposals/2026-09-30-intake-chat-repair.md`, including the intake-only learning exception and corresponding governance updates. The exact reviewed protected patch SHA-256 is recorded in that proposal and the approval ledgers.

## Causes and repairs

- Historical model-output failures were stopping new intake preparations before model dispatch. Only a matching owner-held running Conductor intake reservation now treats past failures as guidance. Full learning reads, outcome records and output validation remain required. Mission execution retains failure enforcement.
- Recoverable public-reader errors lost their categories through sanitization. HTTP denial, retrieval failure, model failure and uncertain response notices now remain distinct.
- Response instructions disagreed about omitted qualification fields. Omission now means unknown; explicit malformed values and ungrounded output still fail. Accounting guidance enumerates the actual fields, references, permitted uses and bounded in-scope quote examples. Chat can make one output-only continuation for an already completed text reply.
- Browser recovery now checks the original saved request after uncertain delivery, validates its identity/operation/completed payload, bounds waits, and offers explicit retry/check controls without duplicating the user's message. Human edits and deliberate clears keep precedence.
- Browser intake imported Node-only validation through provider metadata. Shared metadata now contains no runtime validator dependency; provider contracts and authority values remain unchanged.
- After restart, the CSS compilation worker stalled scanning archived model/research data. `app/globals.css` excludes `data` from utility-class discovery. The archived assets and UI design tokens are preserved. Preview then returned HTTP 200 and passed desktop/mobile checks.

## Live verification

| Check | Result |
| --- | --- |
| Original Iran request through intake chat | HTTP 200, completed, three grounded descriptors; substantive reply and a timezone clarification |
| Public source `https://raw.githubusercontent.com/usgpo/api/main/README.md` | Retrieved 18,937 characters; source review completed with three grounded descriptors and claims explicitly unverified |
| Mission/runtime POSTs during those checks | Zero |
| Client errors during those checks | Zero |
| Fresh Preview after restart, desktop/mobile | HTTP 200, blank request, no overflow, no client errors, zero automatic intake POSTs |

Successful live AI calls were not repeated after restart. Saved operation IDs and detailed results remain in `/home/agent/workspace/outputs/intake-live-verification.json`.

## Automated verification

- 480 TraceGrid regression checks passed.
- 146 additional governance/workflow checks passed, including all approval fingerprints.
- 25 plan-review checks passed.
- 16 provider/OAuth checks passed.
- Total: **667 server checks, zero failures**.
- **14 desktop/mobile browser scenarios passed**, covering blank intake, grounded prefill, manual edits/clears, prompts, optimization review/acceptance, plan conversation, blocked retry, lost-response lookup and denied-source fallback.
- Six recovery scenarios were rerun successfully after the final CSS compilation correction. Actual desktop/mobile Preview was also rechecked without AI calls.
- Lint: zero errors, seven existing warnings in the installed workspace.
- TypeScript: the same 23 diagnostic locations/codes as the prior baseline; no new diagnostics. This is not a clean project-wide typecheck.
- Whitespace checks and restored-source integrity checks passed.

## Restart recovery and Cursor preservation

The restart replaced the unsaved work with generated baseline `f697ff2`. The approved recovery archive survived outside the app workspace and restored all 34 archived files byte-for-byte. The authoritative managed source additionally restored `lib/request.ts` and `next.config.mjs`, which had been regenerated during restart.

Fresh managed exports before saving matched the reviewed `6863879` source; no additional incoming Cursor changes were present in that export. Preserved collaborator repairs include:

- Owner-locked governance above the critical rules in `teable.md`.
- Matching root/AxiomForge Mission Tool Map schemas, including `REFERENCE_HOLDINGS` and the source `notNull` definition, without altering live table columns.
- Successful empty HTTP 200 write handling in `lib/request.ts`.
- Model/ONNX external-package and file-tracing configuration.
- Existing provider integrations, native intake boundaries, current-session workspace behavior and database coordination.

The linked repository is `qlconsulting/tracegrid_app`, branch `main`. Saving a local commit is the platform's managed-sync path. No manual push, replacement remote, external GitHub credential or unreviewed branch merge was used. A saved app version alone does not establish outgoing remote delivery; unmerged Cursor branches are outside the source provided by this managed export.

Production publication remains separately blocked by the previously documented managed uploader's 10 MB request limit. Required models, research archives and reference documents were preserved.
