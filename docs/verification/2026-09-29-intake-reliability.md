# Intake, source analysis and mission launch verification — 2026-09-29

Quintin requested repair of the source and launch failures shown in the 08:03 and 08:07 screenshots, with automatic grounded filling, source/goal conversation and a working approval-to-execution path. Scope and authorization are recorded in [the repair record](../proposals/2026-09-29-intake-reliability.md). The threshold remains a coherent human objective plus at least three distinct grounded Who/What/When/Where/Why cues; it is separate from information confidence.

## Production diagnosis

Read-only saved-state inspection used journal revision 1194. Reuters retrieval `source_1c79df48-7a81-4bf9-b486-48d02bc0f441`, created at 15:02:16.812Z, had settled as blocked with a generic extraction notice. Reading its existing snapshot `sd_mumt23lf1v05o03zoe` showed an explicit extraction-provider block. No scrape was resubmitted. A separate bounded direct GET of the exact Reuters URL returned HTTP 401; no article text was obtained.

The saved conversation contained the actual human objective “I want updates from mainstream media for today surrounding the war in Iran”. Review `41cf957b-fa02-4fb9-86e1-8a861070b5ca` understood the request in its answer but saved no objective or grounded cues. Later cue reviews retained Iran/today but missed the topic. The deterministic grammar did not recognize this information-request form. Qualification `13b7f033-20a3-4c37-a627-0b08d763ab08` therefore failed despite the human-authored request. The active failed URL was also an independent source prerequisite.

Browser and isolated workflow tests subsequently exposed three additional optional-field inconsistencies: the legacy plan-only endpoint had stricter validation; native input required display labels despite valid qualification; untouched empty source preferences blocked every proposed source. Final completion also required optional analytical sections even when no analyses were requested.

## Result

- Shared human-intent recognition and exact-quote topic/country/relative-time extraction now recognize the actual request as three cues: What = `war in Iran`, Where = `Iran`, When = `today`. Who/Why, calendar dates and timezone remain unfilled unless supplied. Source-derived wording still needs adoption. Reviewed human requests can fill supported fields even when the model's optional fields are omitted.
- Supported suggestions retain their literal grounding. The broader regression caught and corrected an over-broad news-word matcher: a stray `news` word in source prose does not enable News focus. Mainstream-media wording can support it. Human changes, deliberate clears and late edits remain authoritative.
- Readiness is versioned `grounded-intake/4`, intake review contract 9. New explicit attempts do not reuse obsolete completed interpretations. Original IDs, running or indeterminate operations, full learning and historical results remain protected.
- Confirmed native page failures and explicit trigger rejections can use one durably reserved direct read of the same public URL. Catalog discovery failure can use the public reader. Unknown submissions and pending snapshots never start another route. Concurrent polls and interrupted fallbacks do not replay. Late native results cannot overwrite a reserved fallback. Website restrictions and unavailable pages receive safe, specific notices.
- **Keep link for later and continue** preserves an unread URL while the user proceeds with chat/current readable inputs. It does not treat the inaccessible article as evidence. The link remains in External Signals.
- Run mission and Generate plan only use the same native preparation and plan-review workflow. Optional labels can remain blank. Untouched source preferences permit a public-source proposal; explicit selections/clears remain binding. The form is not silently populated with default source selections.
- An evidence-backed core summary can complete with no optional analysis sections selected. Selected analyses still require sections. Assigned agent definitions, recorded collection, source/evidence provenance, passing QA and Conductor acceptance remain mandatory.

## Verification

| Check | Result |
| --- | --- |
| Relevant server regressions | **352/352 passed**, 43 files, 0 failed/skipped/cancelled; 53,025.537321ms. Includes all eight governance locks, source formats/retrieval/privacy/provenance, grounding/clears/context, native fallback, learning, qualified launch, planning, refinement, approval, cancellation and account/session isolation. |
| Final source race/provenance regression | **54/54 passed**, 4 files, 0 failed/skipped/cancelled; 12,915.126968ms. Run after adding late-native-result fencing. These overlap the 352 tests and are not additional unique tests. |
| Actual component intake/launch browser cases | **22 passed** at 1440px and 390px: deterministic intake, accepted optimization, concurrent source/chat review with late edits, source adoption, information-request chat, plan-only, direct mission request, failed URL continuation, real TXT multipart extraction, pasted source, and URL source reading. All reached the expected review state; zero pre-approval collection. |
| Actual component chat browser cases | **8 passed**: blank settings, refinement acceptance/invalidation, chat edits and clears, and saved plan discussion with separate acceptance, at both widths. |
| Actual component prompt browser cases | **18 passed**: blank/adopt/low-cue/pending/failure/late-edit/recovery-admin/recovery-user/question states at both widths. |
| Static checks | ESLint passed all changed TS/TSX/JSX/CJS plus new helper/test; `git diff --check` passed. |

The **48 controlled browser scenarios** bundle real components and use actual intake/mission services with isolated journals and controlled model/reader replies. They assert no page errors or horizontal overflow. The launch suite exercises the native phase sequence through plan approval; the new server workflow test separately accepts a plan, approves required tasks, performs exactly one isolated fixture collection and reaches completed with real evidence/QA records in that fixture. No production mission was started by verification.

Reproducible browser commands:

```sh
NODE_OPTIONS=--max-old-space-size=256 node --conditions=react-server tests/tracegrid-qualified-launch.browser.cjs
NODE_OPTIONS=--max-old-space-size=256 node --conditions=react-server tests/tracegrid-mission-chat.browser.cjs
NODE_OPTIONS=--max-old-space-size=256 node --conditions=react-server tests/tracegrid-prompt-feedback.browser.cjs
```

Final source checks:

```sh
NODE_OPTIONS=--max-old-space-size=256 node --conditions=react-server --import tsx --test --test-concurrency=1 tests/tracegrid-intake-reliability.test.ts tests/tracegrid-native-intake.test.ts tests/tracegrid-source-retrieval.test.ts tests/tracegrid-intake-ingestion-lock.test.ts
```

Three legacy assertions that treated unadopted source-only wording as ready were corrected to require false/null intent while preserving detected cues. Explicit adoption remains tested. The managed workspace had again omitted the owner-governance notice in `teable.md`; only the previously approved notice from `61f190d` was restored, preserving current data documentation. CODEOWNERS and CI include the new helper/regression and source/native-input wiring; optimizer formula and GRIDICON scoring remain unchanged.

## Limits

This verification made no paid model call, new scraper submission, production mission/evidence write, or publication. Full-project typecheck/build and a complete authenticated Preview session were not run. The controlled browser checks are not claimed as a live-provider execution test. The identified Reuters page remains inaccessible through the tested routes: a readable copy or another accessible source is required to analyze that content. Arbitrary site access, adequate tool availability and valid model/provider responses cannot be guaranteed for every input; unavailable or insufficient inputs must remain explicit rather than fabricated into success.
