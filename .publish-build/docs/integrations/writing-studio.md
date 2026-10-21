# Intelligence Information Report — Writing Studio transplant

The Intelligence Information Report tab hosts the Writing Studio supplied by the owner in `Writing-Studio-Exact-Replication.md`, revision `f1f720cfb436d85be955711cffda2ed890322a16`. Its editor, document renderer, assistant rail, conversation handling, revision-conflict controls, appearance options, picture lifecycle, focus modes, and document export layout are retained. Product names, logos, and the blue palette are adapted to TraceGrid.

## Source and reproduction

- Supplied Markdown SHA-256: `44bb158713cfd0db61277e5cc00d5ff8d9da6dd46657ccdf7132406d0058b43d`.
- All 238 embedded source files were extracted and verified against the supplied checksums before integration.
- `vendor/writing-studio-original.tar.gz.base64` preserves that extraction as ASCII text so managed source synchronization cannot reinterpret gzip bytes as UTF-8. Decoding it yields the exact original gzip, SHA-256 `6b670af8d4f1ac0fa984b6681cdf64840d568fcff94362c7de54ac2a539c4bec`. The checksum manifest is `data/research-archives.json`; installation or `pnpm data:restore` materializes the ignored `vendor/writing-studio-original.tar.gz` locally. `readArchivedInput()` in `scripts/restore-research-data.mjs` can also read and verify the original directly without an installation step.
- `vendor/writing-studio-source.json` records source and final transplant hashes, source revision, destination ports, and integration exceptions.
- `scripts/import-writing-studio.mjs` applies the name, color, URL, credential-alias and import substitutions to a verified extraction. It refuses to overwrite an existing transplant.
- `vendor/writing-studio-presentation.json` records the owner's subsequent live-preview presentation changes, reapplied by `scripts/writing-studio-presentation.mjs`: graphite/violet gradient canvas and header, readable header text, and a transparent TraceGrid signature on the right above the date and divider. The header reserves space for the mark on desktop and mobile. Content panels, appearance controls, saved report values and export layout retain their original behavior.
- `scripts/build-writing-studio-styles.mjs` scopes the supplied stylesheet to the studio and its dialog, avoiding changes to other TraceGrid screens.
- Original skill files remain intact. The copied generation scripts verify the full assistant-skill and content-governance bundles; the studio retains the supplied 15-section writing prompt.

The component-parity test decodes and verifies the committed text archive, extracts the original gzip, and compares every transplanted component to the source after the declared substitutions. It also compares the document renderer, export layout, appearance and picture contracts, draft parser, conversation context and writing prompt. Source files must not be shortened into substitute implementations during later maintenance.

## Destination wiring

The page remains under `/analyst/intelligence-report`, using the existing TraceGrid analyst layout and sign-in. No mission execution or other analyst tool is called by the studio.

The adapters under `lib/tracegrid/writing-studio/` replace source-app infrastructure:

| Boundary | Destination behavior |
| --- | --- |
| Authentication | Existing verified TraceGrid identity and listed administrator role; no source-app user table or account grant is copied. |
| Saved reports and exported files | Owner-scoped records in the existing NoCodeBackend `runtime_journal`: a document's content, and the PDFs TraceGrid issued for it, exactly as issued (2026-10-15). Assets accept only a PDF TraceGrid issued (its fingerprint must be on record); no HTML, PowerPoint or other rendering is stored, so none can be edited and passed off as a TraceGrid document. |
| Profile and calibration | Separate owner-scoped journal collections with revision checks; these are document preferences, not mission learning. |
| Connected workspaces | Owner-scoped, encrypted connection data with administrator-controlled changes. Existing `MCP_TOKEN_VAULT_KEY` protects connection storage and source OAuth flow state. |
| Outbound requests | Each server-side wire request goes through `studioFetch` and the existing `api_jobs` gate before dispatch. Automatic redirects cannot send an unrecorded second request. |
| AI billing | Instance models only, using app credits, including the default-selection path. |
| Context | Only this account's saved report documents and preferences. The source app's business notes, leads and websites, other analyst tools, and mission data are not connected. |

Journal pieces are at most 240 characters, with a compressed envelope, owner and payload checksums, and a unique revision head published after all parts. Concurrent writes use separate content groups, so they cannot mix chunks. A rejected write is not retried; an uncertain successful write can be recovered through readback. Missing storage fails closed with the owner's specified no-data-loss message. The app does not create tables or fall back to Teable storage.

The original local conversation/history behavior is preserved under a TraceGrid-specific browser namespace. Durable saved reports are offered through the original saved-draft entry points. The broader Assets screen from the source application is not part of this single-tab transplant.

Server actions accept up to 24 MB to preserve the source's bounded file-export workflow. Authentication, file validation, account scoping and origin checks remain in force. Download and document-workspace callback routes are copied with destination imports and app identity.

## Provider configuration limits

The source code for optional integrations is retained, but source-app grants and private renderer templates are not transferable credentials.

- Native document editing, app-credit replies, document appearance, manual pictures, protected PDF export and journal archiving are wired to TraceGrid. A document leaves TraceGrid only as a PDF the server lays out, locks against editing, certifies and fingerprints, and the PDF says a TraceGrid user composed it (`docs/governance/report-standard-lock.md`). Export keeps the issued PDF in Assets with the document's content.
- Email a copy (2026-10-15), in the editor's header and on every assistant document: the server issues the PDF as an export does and emails it, checked as TraceGrid's own and issued to this account, to up to three addresses from support@tracegrid.ai (`docs/integrations/report-protection.md`).
- Where Cloudflare Browser Run is not configured (the Teable preview), CustomJS prints documents, on A4.
- Prompt improvement retains its original `PRETTY_PROMPT_API_KEY` requirement; that key is not currently granted to this app.
- External document operations require the user's connected Document Workspace account and retain their explicit action confirmation. Copying source code does not authorize sending documents or messages.
- Slide decks the assistant makes are issued as protected PDFs (2026-10-15), each slide a page of its own with the speaker notes after them; no PowerPoint file is made. Where PixelDrive and the destination-approved template IDs (`TRACEGRID_IIR_SLIDE_COVER_ID`, `TRACEGRID_IIR_SLIDE_COLUMNS_ID`, `TRACEGRID_IIR_SLIDE_STEPS_ID`) are configured, their branded backgrounds are drawn behind the slides; otherwise the slides use TraceGrid's own layout.
- Existing destination aliases are used for the source's CustomJS, Fuse, PaperGuide, MiroMiro and PixelDrive keys. Those optional provider workflows have not all been exercised live.
- The source's secondary platform-mediated picture service is unavailable under the owner's recorded direct-call rule. Its original omission notice remains. The primary copied picture workflow and manual picture controls are retained; paid image generation has not been live-tested for this transplant.

These are deployment/configuration limits, not claims of full provider-capability parity. No third-party message, production credential change, publication, or infrastructure creation was performed.

## Threat-assessment reference

The owner's intended next-stage report structure and Information Environment focus are recorded in [the assessment reference](../reference/iir-annual-threat-assessment-2026.md). This stage preserves the supplied studio; it does not silently impose a new content template or treat the assessment's dated judgments as current verified facts.

## Checks

```sh
node --conditions=react-server --import tsx --test --test-concurrency=1 tests/tracegrid-writing-studio.test.ts tests/tracegrid-analyst-axiom.test.ts tests/tracegrid-axiom-optimize-lock.test.ts
node vendor/writing-studio/scripts/build-assistant-skills.mjs --check
node vendor/writing-studio/scripts/build-content-governance.mjs --check
node tests/tracegrid-writing-studio.browser.cjs
```

The browser regression uses a signed-in test context and intercepted server-action replies to avoid paid providers. It covers desktop and mobile layout, editing, appearance, normal replies, concurrent manual edits, pending revisions, close protection, picture locking, save, protected PDF export (no HTML export) and reopening. The unit tests cover source parity, storage isolation, concurrent writes, missing/partial parts, lost responses, no-write-retry behavior, export safety and app-credit selection.

A separate live check obtained a normal managed-model answer in 14.1 seconds without modifying the draft. A temporary report archive was read back from NoCodeBackend, including its actual HTML bytes; an owner-scoped tombstone then removed only that verification document from the visible saved list. No existing user report was removed.

Final verification: 43 focused studio, analyst-boundary, Axiom parity and optimize-lock tests passed; targeted lint and the desktop/mobile browser workflow passed after sandbox recovery. The production build was interrupted by the sandbox restart. A subsequent whole-project TypeScript run exhausted its 1 GB heap limit; full-project compilation is not claimed passing. The complete upstream tree comparison against `45fa9c67ebe17948ed60a1639d40bfdc5a4dc734` found no missing files and only the four intended existing-file modifications, alongside the new studio files. Authoritative generated context was restored separately without altering its contents.
