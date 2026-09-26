# Contextual ingestion controls and accepted-mission recovery — 26 September 2026

The ingestion flow now supports grounded suggestions for all 14 preparation fields: name, description, date boundaries, focus, keywords, source scope, time zone, analytical outputs, expected deliverable, search targets, priority, required confidence target, and output language. Contextual source suggestions cover relevant features, deliverables and literal targets; urgency, confidence targets and translation require explicit human direction.

## Root cause and behavior

The previous source/request schemas exposed only eight fields. The model prompts also explicitly prohibited changing outputs, deliverables, targets, priority, confidence and language. No merge or ownership handling existed for those controls. Untouched defaults such as Executive Brief and Low priority were treated as already filled.

Source review v7 and intake review v5 use shared validator-derived suggestion contracts. Both browser and server merges accept supported recommendations, preserve supporting quotations, and protect manual edits or clears. Source replacement clears only source-owned values. Late responses cannot apply to a replaced source. Generated search targets and deliverable specifics are excluded from human-request text and cue fingerprints, preventing self-triggered review loops and inferred objective approval.

The UI labels recommendations beside their relevant controls. Source-supported features and source categories become checked/unchecked, focus checkboxes change, deliverable format changes, and literal targets become visible. Features are a complete proposed selection, so unrelated defaults can be deselected. A human edit owns the corresponding field, including deliberate deselection or a return to a default.

Dates retain literal grounding and adoption rules; historical dates do not automatically become active collection limits. Required confidence is a user target, never a measured score. Skills, tool permissions, AxiomForge prompt generation, human plan acceptance and exact-task approvals remain separate controls. No mission starts from a suggestion.

## Verification

- `pnpm test:mission-review`: **112 passed**. Includes model-wire tests for expanded source/request contracts, the three source paths, grounded sensitive settings, ownership, source replacement, late response rejection, recovery restrictions and unchanged plan acceptance.
- Browser checks used **controlled API responses with the actual UI and shared merge functions**, not live source/model calls. URL and file paths passed at 1440px; direct entry passed at 390px. Every path populated feature buttons, source categories, collection-focus checkboxes, deliverable and targets. Manual feature deselection, a changed deliverable and an edited mission name persisted. No browser exceptions or horizontal overflow occurred. No live intake or mission records were written by these fixtures.
- Scoped ESLint and `git diff --check` passed.
- Full TypeScript checking still reports the four existing platform diagnostics and eight incoming GRIDICON-related diagnostics (six in the frozen badge, two in its score test). No clean full typecheck or production build is claimed.
- `pnpm test:gridicon-lock`: **2 passed**; `pnpm test:vader`: **3 passed**. No governed file, hash, scorer, handoff enricher, UI badge, agent scope or monitor cap was changed. A review task titled exactly **GRIDICON governance approval required** records the frozen-file diagnostics for Quintin.

## AxiomForge endpoint and saved acceptance

The screenshot error came from a legacy `AXIOMFORGE_URL` pointing at a temporary sandbox. Production rejected that address. During recovery the newly discovered AxiomForge Preview was unavailable too, while its published machine endpoint returned HTTP 200 with `ready: true` using the existing TraceGrid grant.

Legacy sandbox bindings now resolve to the verified, platform-assigned AxiomForge origin `https://appshwqa1kb8gtxhpe1.teable.app` in both environments. An explicitly configured published HTTPS origin remains supported. Invalid URL shapes, embedded credentials, custom ports, query strings and fragments remain rejected. API keys stay inside the existing destination-bound server transport. No credential was rotated or rebound; no app was published by this work.

The Apollo 11 plan was actually accepted at `2026-09-25T22:16:38.118Z`, revision 1, digest `1b0c8ca1ca75368c0d2a61bac4c49ac85d09ef3fd9994610e728b420eecf89e3`. The first specialist definition stopped at the learning gate before dispatch. The old lifecycle logic incorrectly closed that recoverable stop and cleared the workspace.

A new owner-only `resume-definitions` command requires the exact unchanged accepted plan, current reviewed tools and enabled agents, an unchanged workspace revision, successful pre-acceptance planning receipts, no specialist cognition, no provider task/invocation or result, and the exact documented pre-dispatch learning blocker. Historical closed records are recoverable only if their own reset workspace remains untouched. Previous lifecycle/blocker history is retained. Current AxiomForge readiness must pass before restoration. Future matching stops retain the active workspace.

At `2026-09-26T00:56:40.274Z` the existing Apollo run was restored through this command. All four earlier cognitive receipts and the exact original acceptance remained unchanged. New a6 and a11 definitions were generated and applied; a7 generation succeeded and its output is durably saved. The following mission checkpoint failed because the runtime journal reached its single-cell limit. a8 was not generated, no provider tasks or invocations were created, and no additional public pages were read.

The latest intact journal revision is 491 (`learning-recorded`), with 260,679 stored characters against a 262,142-character long-text limit. Adding the saved a7 artifacts to the assigned agent produces 266,087 characters even with gzip level 9. This is a confirmed capacity failure, not an unknown model outcome. Pending checkpoint `039515dd-d03b-4f11-81a3-36d3597fe473` remains in process memory; the successful a7 output itself is durable in receipt `5c7c8754-9f18-4171-9205-bbe50bf07fdd`. No generation or failed oversized write was replayed.

**Unresolved:** the simulation is now indeterminate after the checkpoint lease expired, and persistence blocks further writes until capacity is repaired and the saved result reconciled. A new journal representation must preserve history and account for the still-published reader; silently switching to an unreadable format would break that deployment. The separate storage repair remains open. Details: [accepted-simulation recovery receipt](2026-09-26-accepted-simulation-recovery-receipt.json).

Changes are available in managed Preview. The published TraceGrid site requires a new publication to receive the code changes; no publication was requested or performed.
