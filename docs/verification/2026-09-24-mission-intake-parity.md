# Mission intake parity verification

Scope: `/mission` and its local intake components, draft validation, preparation, and compatible date/time conversion. No publication.

## Result

The intake uses a centered `max-w-5xl` column, separate source and request cards, 24px corners and spacing, feature tiles, retained Mission settings, and the requested source-platform ordering. TraceGrid names, dark palette, violet accents, AxiomForge treatment, native submission, saved history, active guard, and existing MissionConsole are retained.

The unavailable `SiLinkedin` import was replaced with `FaLinkedin` from the installed `react-icons/fa`. Every new React Icons and Lucide import was checked against installed exports.

Direct Entry keeps separate source and request drafts. Source text feeds the existing supporting-material field; a direct request joins the human request once and is not source evidence. Existing extraction and authorized URL retrieval endpoints are unchanged. Switching inputs discards stale responses and retains URL request identities, including interrupted requests. Files require the supported extension, nonzero size, and the existing 10 MB bound.

Run mission validates the form, prepares the current request and optional AxiomForge prompt when needed, saves the prepared draft, and issues the native start command. Valid preparation is reused. Duplicate clicks are guarded synchronously; an unconfirmed start retains its original request body and ID for checking. Server receipt checks, permissions, and execution remain authoritative. Explicit Send request still prepares without starting a mission.

User edits, blanks, objective adoption, and descriptor provenance remain intact. Appending assistant replies no longer drops user messages and invalidates a freshly prepared receipt. Automatic source review cannot overwrite a subsequently prepared qualification or prompt. Empty feature/source selections can be saved as drafts but fail launch validation. The composer supports the 16,000-character combined request limit.

The date/time adapter preserves legacy whole-day dates, explicit local times, timezones, open boundaries, and daylight-saving checks. Suggested source dates do not become collection boundaries until adopted. Qualification, prompt scope, and native input use the same effective window. Original/translated output preferences and the existing translation-availability disclosure remain visible.

## Verification

- Existing full regression suite: **211 passed**, zero failures.
- New Mission parity regressions: **5 passed**, zero failures. Covers explicit empty selections, independent request/source text, retained user history and stable receipt, local times/DST/adopted dates, and request length.
- Scoped ESLint and `git diff --check`: passed.
- Production `pnpm build`: passed.
- `pnpm exec tsc --noEmit`: the same four existing errors in `app/auth/google/callback/route.ts`, `app/auth/teable/callback/route.ts`, `lib/auth.ts`, and `lib/credentials.ts`; no errors in changed intake files.
- Controlled Chromium checks ran against the actual intake components, WorkspaceProvider, and unchanged MainLayout/Sidebar, using production CSS. Navigation was substituted and API calls intercepted; no test could write operational data or invoke live models/providers.
- Desktop 1440px and mobile 390px checked. No page overflow or clipped source tiles. Social tiles use five desktop columns; media/research uses three, reducing to one at narrow widths.
- Checked all source tabs, six upload extensions, oversized/unsupported rejection, drag/drop, removal, stale URL results, independent Direct Entry drafts, source review, human-cleared descriptors, late qualification responses, Ctrl+Enter, reset retention, source/feature All/Clear/default actions, dates/timezone, all four translation choices, optional prompt artifacts, Save Draft/reload, history isolation, New mission, and active-mission guard.
- Two isolated submission scenarios passed: preparation on Run mission and reuse of existing valid preparation. Each simulated double-click produced exactly **one intercepted native start**. The existing console rendered the controlled saved result without executing a provider. No browser page errors.

## Visual comparison and remaining differences

All three supplied screenshots were compared side by side with actual component renders. Source card proportions, equal tabs, request hierarchy, five-point spectrum, composer, AxiomForge panel, source ordering, and desktop column counts match the reference structure. The comparison artifact is `mission-parity-comparison.png` supplied with this change.

Intentional differences are TraceGrid's retained palette/typography, names, four recommended outputs and complete native feature catalog, additional Mission settings/history/actions, longer governance explanation, and explicit timezone/translation availability text. These make the complete page longer than the reference. The existing application shell was not restyled. Inactive uploaded-file binaries are not persisted by the browser; when their extracted source is no longer the active saved source, the user may need to choose that file again after reload. Active extracted source text remains saved through the existing workspace.

Live authenticated Preview verification remains blocked: port 3000 stopped responding during the work, and the platform's `restart-preview` API returned **“Agent is already responding in this conversation. Please wait.”** No duplicate server was started. Therefore this report does not claim a fresh live HTTP 200. The icon repair is verified by installed exports, successful production compilation, and actual-component browser rendering. Recheck authenticated `/mission` after the platform restarts Preview.

Existing provider eligibility, AxiomForge endpoint availability, translation availability, and prior execution blockers were not repaired or retested through paid calls. No sibling app, tool grant, credential, governance foundation, storage architecture, or operational record was changed.

## Changed files

- `components/tracegrid/pages/MissionIntake.jsx` — scoped composition, readiness, native preparation/start, retained actions.
- `components/tracegrid/GroundedRequest.tsx` — request UI, shared preparation, source-review race protection, receipt-safe conversation handling.
- `components/tracegrid/intake/SourceInput.tsx` — source tabs, extraction/retrieval states, independent drafts and stale guards.
- `components/tracegrid/intake/FeatureScope.tsx` — existing feature IDs with friendly tiles and explicit selection actions.
- `components/tracegrid/intake/MissionSettings.jsx` — existing settings and source hints in their own panel.
- `components/tracegrid/intake/SourceScope.tsx` — ordered emblems, source selections, date/time and language controls.
- `lib/tracegrid/intake/draft.ts` — local readiness and receipt-safe draft submission helpers.
- `lib/tracegrid/intake/window.ts` — compatible date/time adapter.
- `lib/tracegrid/intake/contracts.ts` — source drafts, optional times, and composer limits.
- `lib/tracegrid/intake/qualification.ts` — direct intent, deduplication, scope and receipt binding.
- `lib/tracegrid/intake/axiom.ts` — same effective date/time scope for optional prompts.
- `lib/tracegrid/conductor/local-input.ts` — native effective date/time scope and optional prompt preference.
- `lib/tracegrid/intelligence-types.ts` — empty intermediate drafts remain saveable; execution validation remains strict.
- `tests/tracegrid-mission-parity.test.ts` — five regressions.
- This verification report.
