# Expected deliverables and Reports

## AxiomForge reference

Refreshed the AxiomForge source with `teable app get-code --app-id appShWQa1KB8GTxHpE1` and reviewed its agent-mode control, matching the supplied screenshot:

- `app/axiom/components/agent/AgentStep2_Mission.jsx`: required **Expected Deliverable Format** and optional **Deliverable Specifics**.
- `app/axiom/store/agentState.js`: 22 format values, from Briefing and Executive Brief through Decision Paper, SITREP, Intelligence Estimate, Talking Points and General. The control stores `mission.deliverableType` and `mission.deliverableSpecifics`.
- The source explicitly says the format influences output structure, tone, evidence presentation and decision-support framing. TraceGrid reuses these values and labels; its report section profiles are implemented locally and do not claim official document-standard compliance.

AxiomForge itself was not edited or deployed.

## TraceGrid implementation

**Feature Scope** retains every existing Requested intelligence outputs choice, label, default and select-all/clear action. A separate **Expected Deliverables** section follows the choices, containing the 22-format selector, optional specifics (2,000 characters), and an immediately updated report-structure preview. New workspaces default to Executive Brief. Legacy missions without the field remain valid and retain their previous rendering.

`mission.expectedDeliverable` is validated and saved in the existing workspace/journal. Native normalization preserves it in `missionRequest.expectedDeliverable`. Format or specifics edits invalidate input-bound qualification/prompt artifacts and are protected by the existing stale-response fingerprint checks. Presentation preferences do not count toward Who/What/When/Where/Why and do not establish the objective. Source/chat prefill cannot silently change the selection; intake review sees the choice and can ask about conflicting conversational requests.

The format and specifics reach the AxiomForge prompt request and per-agent specification request, native Conductor context, credit-powered report generation, consolidation, and independent QA. User specifics remain data, not interpolated system instructions. Existing locked foundation, learning, agent loop, skills, permissions, source scope, translations and execution gates remain in place.

For an explicitly selected format, generation returns a persisted `formattedReport` with the format, ordered sections and evidence IDs. The server rejects missing or mismatched formats, missing/reordered sections, and citations outside the supplied evidence. Native consolidation still requires exactly the selected analytical features. Independent QA receives both representations and all their citations. Selecting a format never establishes additional analytical scope or grants capabilities.

**Reports** renders saved native mission results directly by exact run ID, including missions with identical names. It preserves each saved report's headings and content rather than applying the current draft's choice. Requests are read-only, aborted when superseded, and cannot advance a mission or mutate the active workspace. Loading, errors, refresh and no-result states are explicit. Draft/QA status, evidence links, original analytical outputs and gaps stay visible. Talking Points and Briefing use speakable list blocks; other products use ordered prose sections suited to their selected profile. The existing workspace-report path supports the same formats and retains its analyst-review-required draft label. Mission Console uses the same native report renderer, and mission JSON includes the saved report.

No new tables, credentials, provider connections or file-export formats were introduced.

## Verification

- `pnpm test:tracegrid`: **218 passed**, including six new deliverables regressions. The standard suite now includes them.
- Existing chat/intake parity suites: **12 passed** separately. Total: **230 passing tests**.
- New coverage exercises all 22 formats, native mapping and workspace persistence, legacy compatibility, exact feature coverage, format/section/citation rejection, prompt invalidation, QA citation coverage, saved-format isolation, and real AI SDK calls against an intercepted Teable-credit endpoint.
- Authenticated Preview browser checks passed at desktop and 390px mobile widths with operational APIs intercepted: all 22 choices; unchanged selected outputs; live structure preview; specifics save/reload/clear; prompt invalidation; native Decision Paper/Talking Points rendering; citations/gaps; original analytical outputs; same-name mission lookup by ID; blocked/no-result handling; late response protection; refresh after errors; workspace immutability while reading saved reports; formatted workspace reports and legacy rendering. No page errors or horizontal overflow.
- Scoped ESLint and `git diff --check` passed. Type checking shows only the four existing platform errors in the Google/Teable callback routes, `lib/auth.ts`, and `lib/credentials.ts`; no changed-file errors.
- Production build passed on retry. The first attempt was terminated with exit 137; the managed Preview subsequently stopped responding. Authenticated browser verification had passed before that interruption; no fresh post-build authenticated HTTP result is claimed.

All generated examples and report contents used for tests were controlled fixtures. No live paid generation, provider collection, operational mission write/replay, external deployment or publication was performed. The tests establish observable contracts and rendering, not an actual completed intelligence mission or private model deliberation.
