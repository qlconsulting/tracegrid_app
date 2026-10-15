# TraceGrid Report Standard lock (hard)

The TraceGrid Report Standard is the one template for every written report and deliverable TraceGrid generates: mission reports, workspace briefings and all 22 Expected Deliverable formats. Its protection covers every document TraceGrid produces: those reports, Information Domain Analysis, the analyst Intelligence Information Report, Grid media reviews and Writing Studio exports. **Only repository owner Quintin can approve a change to it.** Nothing here may be altered inside Cursor, Claude, Teable or any other tool without his explicit written approval of that exact change.

## Governed files

These files are hash-locked by `tests/tracegrid-report-standard-lock.test.ts`. Any edit, including whitespace or comments, changes a SHA-256 and fails the test.

- `lib/tracegrid/deliverables.ts`: deliverable formats, the report data model, the tool schema and the integrity checks every report passes.
- `lib/tracegrid/deliverable-structure.ts`: the section skeleton of each deliverable (essential, default and paired sections).
- `lib/tracegrid/deliverable-templates.ts`: the Mission Conductor's server-only guidance: the frame, each deliverable's intent and collection focus, doctrinal basis, section guidance, visual cues and writing rules.
- `lib/tracegrid/deliverable-export.ts`: the server-only renderer that draws the frame, sections, visuals, sources and footer.
- `lib/tracegrid/report-logo.ts`: the embedded TraceGrid signature.
- `lib/tracegrid/report-pdf.ts`: the single issuing path. Cloudflare Browser Run prints the document when it is configured; otherwise CustomJS HTML-to-PDF prints it. The PDF is then protected, certified and fingerprinted. Also verifies a file against the recorded fingerprints.
- `lib/tracegrid/pdf-protection.ts`: the AES-256 encryption that carries the document permissions, and the TraceGrid certification signature.
- `lib/tracegrid/report-compose.ts`: the server layouts for documents composed from content the browser holds (Intelligence Information Report, Grid media review, Writing Studio).
- `lib/tracegrid/report-file.ts`: the browser's only document helpers: request an issued PDF, preview it, save it.
- `app/api/reports/document/route.ts`: issues the mission reports and the workspace report the caller may already view.
- `app/api/reports/pdf/route.ts`: issues documents composed from content the browser holds.
- `components/tracegrid/ReportDocument.tsx`: the viewer. It shows the issued PDF as the preview, with Download PDF.
- `tests/tracegrid-deliverables.test.ts`: the behavioral proof of the standard.

## What the standard requires

- **One frame for every report.**
  - Header in the Writing Studio style: the eyebrow `TraceGrid | <what this report delivers> • Open-source assessment`, a title taken from the inquiry, a one-line focus, the faded TraceGrid signature centered between the top and bottom of the card, and a meta row stating "TraceGrid analytic draft · Not an official DoW or IC product".
  - Then an executive summary (bottom line and confidence), numbered section cards ("01 / Title — headline"), sources and reporting notes, and a footer with a content-derived document ID.
- **The Expected Deliverable states intent.** It tells the Mission Conductor what the reader needs from the collected information and tailors the sections inside the frame. Each deliverable keeps its doctrinal basis. Essential sections are always present; default sections appear when the evidence supports them; the Conductor may add sections a mission needs.
- **The deliverable name says what the report delivers for its reader** (for example "Commander's Executive Brief"). It is never the bare format name and never claims official authorship, approval or markings.
- **Visuals are circumstantial.** They appear only on cues from the request, the selected outputs, the focus or supplied material, and only when the evidence supports them. Every chart number must be stated in the collected evidence. Charts and images fill the space beside or across the text they accompany.
- **Every document leaves TraceGrid as a protected PDF.**
  - The server prints it with Cloudflare Browser Run when that printer is configured, and with CustomJS HTML-to-PDF (`POST https://e.customjs.io/html2pdf`, key only in `x-api-key`) when it is not. The print is a provider call, recorded in `api_jobs` before it is sent. A print the printer cannot finish (HTTP 422) is tried once more without waiting for slow images. A print over 20 MB, or a protected PDF over 24 MB, is not issued.
  - The PDF is encrypted with AES-256 and an empty open password, so anyone can open, read and print it. Copying text is allowed. Editing, annotating, filling forms and assembling pages are not.
  - When the TraceGrid signing certificate is configured, the PDF carries a certification signature that permits no changes. Signature-aware readers such as Acrobat flag any change made after issue.
  - When the signing secrets are set but cannot be used (a missing half, a key that does not match the certificate, a certificate outside its validity), nothing is issued until they are corrected, so no document is silently left uncertified.
  - The SHA-256 fingerprint of every issued PDF is recorded in the NoCodeBackend table `report_fingerprints` before the file is released, with the issuing account only as a SHA-256 digest (`issued_by`). A document whose fingerprint cannot be recorded is not issued.
  - Anyone can check a file at `/verify`. The check is public, so it is bounded: each network (an IPv4 address or an IPv6 /64) checks one file at a time and at most 30 every ten minutes, a server instance checks at most two files at once, and an upload must arrive within 30 seconds.
  - A run that issues its document at the end, such as an Information Domain Analysis, checks before it starts that TraceGrid can issue it and that the signing certificate will still be valid when the run ends.
  - A document composed from its user's own content (the Intelligence Information Report, Grid media reviews, Writing Studio documents) states on every page, and on its cover, that a TraceGrid user composed it and that TraceGrid certifies only that the file is unchanged, not its content; `/verify` says the same. Documents TraceGrid generates carry the frame's "Not an official DoW or IC product" line.
  - The printed document may load images and inline styles only: no scripts, frames, forms or remote fonts.
  - Conforming PDF readers enforce the permissions. The certification signature and the recorded fingerprint are what prove a file is exactly as TraceGrid issued it.
  - No HTML, Word, text or unprotected PDF export of a TraceGrid document is offered anywhere in TraceGrid.
- **The format stays protected.**
  - Guidance, rendering and printing run on the server.
  - The browser receives the issued PDF only, never a report's markup, the renderer or the guidance. The preview is the PDF itself.

## Wiring the lock test checks

- `components/tracegrid/MissionReport.tsx` and `components/tracegrid/GeneratedBriefing.tsx` show reports through `ReportDocument`, which loads the issued PDF from `/api/reports/document`.
- `app/(analyst)/analyst/information-domain/InformationDomain.tsx` shows the PDF its run issued through `ReportDocument`. The run's route streams the outcome only: the issued PDF and a run summary.
- `lib/tracegrid/conductor/qa-handoff.ts`, `lib/tracegrid/conductor/service.ts` and `lib/tracegrid/intelligence-execution.ts` load the guidance.
- `lib/tracegrid/intake/axiom.ts` passes the deliverable intent to intake.
- The analyst Intelligence Information Report, Grid media reviews and Writing Studio reports export through `composeReportPdf`. The Writing Studio assistant's PDF documents are issued through `issueReportPdf`. Workspace history downloads leave generated reports out.
- `/verify` and `/api/reports/verify` are public, so anyone can check a document.

## Prohibited without explicit owner approval

- Changing the frame, the section skeletons, the guidance, the integrity checks, the renderer, the viewer, the issuing path or the protection (encryption, permissions, certification and the fingerprint record).
- Adding any export format for a TraceGrid document other than the protected PDF, or issuing a PDF without its protection or without a recorded fingerprint.
- Moving guidance, rendering or printing into code that reaches the browser, or sending a report's markup to the browser.
- Showing a report outside `ReportDocument`.

## How to request an approved change

1. Describe the exact change and why it is needed.
2. Wait for Quintin's written approval of that change. Approvals are change-scoped; a prior approval does not cover a later change.
3. In the same commit, update the governed files, their SHA-256 values in `tests/tracegrid-report-standard-lock.test.ts`, and the ledger below.

## Approval ledger

- 2026-10-15. Quintin: "the custom js api can be used for the pdf." The Teable preview has no Cloudflare Browser Run binding, so Information Domain Analysis stopped before it started. When Browser Run is not configured, CustomJS prints the HTML to PDF. The PDF is still encrypted, certified when the signing certificate is set, and fingerprinted before it is released. Browser Run remains the printer wherever it is configured. No report frame, confidence rule, or analytic output changed. Files: `lib/tracegrid/report-pdf.ts`, this lock document, and the hashes in `tests/tracegrid-report-standard-lock.test.ts`.

- 2026-10-14. Quintin: "This is great, just ensure graphs or images are fitted to fill as much empty space as possible as in the original. Also, Ensure "Executive Brief" is replaced by whatever the report is being created to deliver. lastly, raise the embroided and faded trace grid logo so that it is centered between the top and bottom of the card and then this will be perfect. After you do this, you can hard lock this template as the template for all written reports or deliverables with my approval required for any changes." and "Also, ensure that the code allows for all generated reports to be exported in pdf format only, no word or other format." This entry creates the lock over the governed files above as they stand in this commit and registers it in `.cursor/rules/owner-governance-locks.mdc`, `teable.md`, `axiom-forge/teable.md` and `package.json`. Owner review in `.github/CODEOWNERS` and the CI step in `.github/workflows/governance-locks.yml` are added by Quintin directly, because remote tools cannot write `.github`.
- 2026-10-14. Quintin: "I do not want the TraceGrid report structure to be able to copied by coding or extraction tools so only pdf downloads should be available without the ability to edit given a user wants to save the information since it is not saved to the workspace.", "These protection rules should be for all TraceGrid produced documents or reports as we want to ensure the integrity of the software and not allow renderings to be edited and presented as TraceGrid native.", "1. Both 2. Okay, you are right, we can allow copy and pasting. 3. All six" (tamper evidence: certification signature and fingerprints; copying text: allowed; surfaces: all six) and "I approve the changes." This entry makes the protected PDF the only form in which a TraceGrid document leaves the server. Cloudflare Browser Run prints it; it is encrypted with its permissions, certified when the signing certificate is configured, and fingerprinted in `report_fingerprints`, with public verification at `/verify`. `report-pdf.ts`, `pdf-protection.ts`, `report-compose.ts`, `report-file.ts` and `app/api/reports/pdf/route.ts` join the governed files. `report-file.ts` replaces `print-pdf.ts`, which is removed. The document route now issues PDFs and the viewer shows them. All six surfaces move to server-issued PDFs: mission reports, the workspace report, Information Domain Analysis, the Intelligence Information Report, Grid media reviews and Writing Studio. Documents composed from a user's own content say so in the PDF and at `/verify`. `.github/CODEOWNERS` gains owner review for the new governed files; Quintin applies that file directly, because remote tools cannot write `.github`. Before release, independent reviews of this change hardened it without widening it: the user-composed notice on every page and the cover, bounded memory and size caps on printing and issuing, one retry when the printer cannot finish, a bounded public check at `/verify`, and a certificate check before a long run starts.
