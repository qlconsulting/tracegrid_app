# TraceGrid Report Standard lock (hard)

The TraceGrid Report Standard is the one template for every written report and deliverable TraceGrid generates: mission reports, workspace briefings and all 22 Expected Deliverable formats. **Only repository owner Quintin can approve a change to it.** Nothing here may be altered inside Cursor, Claude, Teable or any other tool without his explicit written approval of that exact change.

## Governed files

These files are hash-locked by `tests/tracegrid-report-standard-lock.test.ts`. Any edit, including whitespace or comments, changes a SHA-256 and fails the test.

- `lib/tracegrid/deliverables.ts`: deliverable formats, the report data model, the tool schema and the integrity checks every report passes.
- `lib/tracegrid/deliverable-structure.ts`: the section skeleton of each deliverable (essential, default and paired sections).
- `lib/tracegrid/deliverable-templates.ts`: the Mission Conductor's server-only guidance: the frame, each deliverable's intent and collection focus, doctrinal basis, section guidance, visual cues and writing rules.
- `lib/tracegrid/deliverable-export.ts`: the server-only renderer that draws the frame, sections, visuals, sources and footer.
- `lib/tracegrid/report-logo.ts`: the embedded TraceGrid signature.
- `lib/tracegrid/print-pdf.ts`: the single export path: print to PDF.
- `app/api/reports/document/route.ts`: serves finished report markup for reports the caller may already view.
- `components/tracegrid/ReportDocument.tsx`: the protected viewer and its Download PDF action.
- `tests/tracegrid-deliverables.test.ts`: the behavioral proof of the standard.

## What the standard requires

- **One frame for every report.**
  - Header in the Writing Studio style: the eyebrow `TraceGrid | <what this report delivers> • Open-source assessment`, a title taken from the inquiry, a one-line focus, the faded TraceGrid signature centered between the top and bottom of the card, and a meta row stating "TraceGrid analytic draft · Not an official DoW or IC product".
  - Then an executive summary (bottom line and confidence), numbered section cards ("01 / Title — headline"), sources and reporting notes, and a footer with a content-derived document ID.
- **The Expected Deliverable states intent.** It tells the Mission Conductor what the reader needs from the collected information and tailors the sections inside the frame. Each deliverable keeps its doctrinal basis. Essential sections are always present; default sections appear when the evidence supports them; the Conductor may add sections a mission needs.
- **The deliverable name says what the report delivers for its reader** (for example "Commander's Executive Brief"). It is never the bare format name and never claims official authorship, approval or markings.
- **Visuals are circumstantial.** They appear only on cues from the request, the selected outputs, the focus or supplied material, and only when the evidence supports them. Every chart number must be stated in the collected evidence. Charts and images fill the space beside or across the text they accompany.
- **Reports export in PDF only.** No HTML, Word or text export of a generated report is offered anywhere in TraceGrid.
- **The format stays protected.**
  - Guidance and rendering run on the server.
  - The browser receives finished markup for one report and shows it in a closed shadow root with per-document class names.
  - Copying a selection yields plain text.

## Wiring the lock test checks

- `components/tracegrid/MissionReport.tsx` and `components/tracegrid/GeneratedBriefing.tsx` show reports through `ReportDocument`.
- `lib/tracegrid/conductor/qa-handoff.ts`, `lib/tracegrid/conductor/service.ts` and `lib/tracegrid/intelligence-execution.ts` load the guidance.
- `lib/tracegrid/intake/axiom.ts` passes the deliverable intent to intake.
- The analyst Intelligence Information Report, Grid media reviews and Writing Studio reports export through print to PDF. Workspace history downloads leave generated reports out.

## Prohibited without explicit owner approval

- Changing the frame, the section skeletons, the guidance, the integrity checks, the renderer or the viewer.
- Adding any export format for a generated report other than PDF.
- Moving guidance or rendering into code that reaches the browser.
- Showing a report outside `ReportDocument`.

## How to request an approved change

1. Describe the exact change and why it is needed.
2. Wait for Quintin's written approval of that change. Approvals are change-scoped; a prior approval does not cover a later change.
3. In the same commit, update the governed files, their SHA-256 values in `tests/tracegrid-report-standard-lock.test.ts`, and the ledger below.

## Approval ledger

- 2026-10-14. Quintin: "This is great, just ensure graphs or images are fitted to fill as much empty space as possible as in the original. Also, Ensure "Executive Brief" is replaced by whatever the report is being created to deliver. lastly, raise the embroided and faded trace grid logo so that it is centered between the top and bottom of the card and then this will be perfect. After you do this, you can hard lock this template as the template for all written reports or deliverables with my approval required for any changes." and "Also, ensure that the code allows for all generated reports to be exported in pdf format only, no word or other format." This entry creates the lock over the governed files above as they stand in this commit and registers it in `.cursor/rules/owner-governance-locks.mdc`, `teable.md`, `axiom-forge/teable.md` and `package.json`. Owner review in `.github/CODEOWNERS` and the CI step in `.github/workflows/governance-locks.yml` are added by Quintin directly, because remote tools cannot write `.github`.
