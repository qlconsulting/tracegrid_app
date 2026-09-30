# TraceGrid intake context and chat verification — 2026-09-28

The delivered Cursor source already passed full mission constraints to the Conductor and Planning Agent. This change adds explicit input accounting at structured intake and mission-stage output boundaries, inactive new intake controls, substantive credit-backed chat, and an owner-governed context policy. It preserves the separate optimization proposal/acceptance flow and ordinary collection approvals.

## Behavior reviewed

- New intake uses an empty factory: no selected sources, outputs, deliverable, priority, confidence target, language, time zone, dates, keywords, targets, focus or mission skill assignments. Existing stored values remain readable. Untouched empty fields can receive grounded suggestions; deliberate human changes and clears remain authoritative. Clearing source-owned outputs retains an explicit empty selection instead of reactivating legacy defaults.
- Generation receives the complete supplied mission and a server-built field/reference inventory. Every provided field must be acknowledged and every reference classified. Applying reference context requires eligibility and exact in-scope quotations. Identical long passages are retained once with explicit original-path pointers; distinct source text is not silently truncated.
- The human mission anchors application. Before an objective exists, the active source can supply provisional suggestions under the existing first-subject quotation gate. Other source drafts cannot establish the objective. The reporting verb `reports` is now excluded from subject keywords, alongside existing reporting verbs, so it cannot falsely connect unrelated reported subjects.
- Organic agent-definition preparation receives the same complete mission, context index and rule. Its artifact validation remains separate; the structured intake and mission-stage outputs enforce the accounting envelope. Generated definitions remain subordinate to the Conductor foundation and stage, evidence, argument and approval checks.
- Intake chat retains the model's substantive answer while readiness remains computed by the server. Both intake and collection-plan discussion use app instance credit models, with no personal-model fallback. Tools can inspect the owned intake, exact reference ranges, current plan and advisory capabilities. A public page read requires an explicitly requested safe HTTPS URL in the current message, uses the existing bounded DNS-pinned reader once, and is identified as unverified context.
- Chat cannot accept a plan, launch collection, grant tools, connect an account, schedule automation or send messages. Model conversations have bounded rounds and deadlines, cache identical context reads, and do not automatically retry uncertain outcomes. Confirmed context-schema failures are blocked rather than recorded as unknown external outcomes.
- Seven governance locks are wired into owner rules, CODEOWNERS and CI. Approved changes are recorded in the intake-context, intake-gates and optimizer governance ledgers. The optimization formula source, runtime fingerprint and proof sources are unchanged.

## Verification results

| Check | Result |
| --- | --- |
| Integrated regression selection | **487 passed, 0 failed**, 58 files, 43.792 seconds |
| Governance | All seven lock suites passed within that selection |
| Actual-component Chromium | Eight scenario groups passed at widths 1440 and 390 |
| Lint | 58 distinct changed code files checked; zero errors |
| Optimizer generated-case proof | 1,000 bounded cases passed; this was not a new million-case run |
| Whitespace | `git diff --check` passed |
| Full TypeScript check | 19 existing diagnostics remain; no new diagnostics introduced |

The regression inventory combines `test:tracegrid`, `test:mission-review`, `test:cancellation`, `test:journal`, `test:axiom-organic`, all governance locks, and OAuth, callback, session-workspace and mission-submission tests, deduplicated. It ran with `--conditions=react-server --import tsx --test --test-concurrency=1` and a 256 MB heap. The generated-case proof used `MISSION_OPTIMIZE_RUNS=1000` and one CPU to bound worker memory.

Browser scenarios mount the actual MissionIntake and CollectionPlanReview components with the managed Preview stylesheet, real intake/plan handlers and services, isolated journals, and controlled model replies. They cover initial inactive controls, substantive chat replies, grounded suggestions, deliberate clears, late human edits, generated descriptions, proposal/discard/stale refusal/exact acceptance, subsequent edit invalidation, saved card state, new-mission resets, persisted plan discussion, and separate plan acceptance without collection.

An integration test exercises the actual plan-chat handler and credit client through an intermediate `read_plan` tool result and a final structured answer. The plan remains unchanged and unaccepted, and no collection task is dispatched.

## Isolated live credit checks

These used the real app credit model with synthetic intake, in-memory journals and controlled learning records. Network access was restricted to the model API. No production mission, learning row, workspace or connection was changed.

- **Intake inquiry:** completed in **12,302 ms**, two model requests, one successful `read_intake` call, substantive reply, and acknowledgement of separate plan approval. Zero collection calls and zero production writes.
- **Source-only intake:** completed in **19,761 ms**, one model request, four grounded source cues, and provisional name/description suggestions. No mission qualification, collection call or production write.

Earlier isolated probes exposed missing accounting and omitted required nullable fields on an informational answer. The final contract supplies exact required field IDs and explicitly requires the complete result shape even for informational replies. The restored code subsequently passed the live inquiry check above. Invalid responses were rejected; no production operation was replayed.

## Existing limits and preservation

The 19 TypeScript diagnostics remain in GridiconBadge, GRIDICON score tests, existing prefill/suggestion-grounding generic types, and the diverse-mission gauge. The full repository is not type-clean. The changes do not claim to repair those separately governed areas.

Accounting and lexical/quotation checks do not prove that a model semantically understood every passage or that a claim is true. Evidence validation, provenance, source coverage, owner acceptance and exact-task approval remain necessary. Public-page chat reads used controlled reader fixtures in this verification; no live public-page chat read or authenticated production mission was run.

Managed source refreshes restored older tracked intake files during verification. Incoming provider catalog, credential, transport, validation, admin and test changes were preserved. Intake changes were restored and the integrated checks rerun on the combined source. Provider compatibility or new account authorization is not established by those controlled checks; this request did not activate connections.

This work is saved for Preview. No publication was performed for this request.
