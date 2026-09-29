# Intake follow-up: September 29, 2026

Status: approved by Quintin on 2026-09-29 through the Intake repair card: **“Approve all fixes (Recommended).”** This authorizes the three protected repairs, supporting wiring, substantive method revisions and matching governance hash updates below. The existing qualified-launch A/B approval remains valid. Automatic recovery, uncertain replay and unrelated governance changes are not authorized.

## Verified failure

The screenshot's request is:

> What are the latest updates surrounding the war in ukraine as of today?

Current code recognizes the human objective but counts only `latest` as When. It misses the quoted topic and location, returning one cue instead of What, Where and When. This reproduces without a model call.

The displayed recovery error is a separate saved prompt reservation:

- Original request: `bf801f5d-25ae-4251-a1ce-69ad55d16224`.
- Cognitive run: `fdfa007f-da75-4568-bcf0-4011cccdffa4`.
- Prompt generation started September 28 at 5:13:07 PM Pacific; its lease expired at 5:16:07 PM.
- The administrator endpoint confirmed eligibility and released only this reservation at September 28, 6:56:18 PM Pacific (`2026-09-29T01:56:18.205Z`). The original operation is now indeterminate, without a prompt. No replay or fabricated model outcome occurred. No expired candidates remained afterward.
- The persisted data does not establish why the original process failed to settle its reservation.

Two other recent model reviews failed the existing reference-accounting validator: source review `b38ae0e6-7364-499a-bca3-15dbf6276e90` and cue preparation `0bbe0189-327d-482a-9489-d862ed5b1165`. The shared error can mean a reference identifier, duplication, reason, application, quotation or scope problem. The rejected payload was not retained, so the exact subcondition cannot be established retrospectively.

## Concrete protected repair requested

1. Recognize explicit subject questions using exact human wording. For this request, What is `war in ukraine`, Where is `ukraine`, and When is `today`. Recognize named geography conservatively, without treating every phrase after “in” as a place. Leave Who and Why unset. Preserve relative timing rather than inventing calendar dates. Share the quoted cue extraction across the immediate display, provisional suggestions and server qualification. Human clears still take precedence; source text and generated text never create human intent. Version the deterministic readiness method so incomplete old receipts are not silently reused.
2. Make the model's reference-accounting output schema enumerate actual reference IDs and the uses each reference is eligible for. Keep the existing validator and full-input accounting mandatory. Add safe diagnostic categories where necessary, without exposing reference text or provider output. Unsupported or unrelated references remain available for validation; they cannot become applied context or evidence. Record a substantive, versioned correction for the exact recorded failed methods instead of deleting failures or retrying an unchanged method.
3. For explicit prompt generation, use current server-computed readiness when the human objective and three cues are already grounded. This avoids an unnecessary intake model review. The actual AxiomForge generation still reads mandatory agent learning, accounts for all inputs and retained references, uses app credits, and retains original request IDs on uncertainty. Insufficient or ambiguous input, and a pending conversational turn that may revise or remove fields, still follows the reviewed interpretation path. Existing valid accepted optimizations, separate plan approval and task permissions remain protected.

Implementation boundaries: `lib/tracegrid/intake/qualification.ts`, `suggestion-completion.ts`, `readiness.ts`, `service.ts`, generation-method/adapter metadata as needed, and the model reference-schema producer in `lib/tracegrid/governance/intake-context.ts` / `lib/tracegrid/chat/credit-response.ts`. Any added cue helper, affected version constants and protected wiring will be included in matching governance ledgers and hash checks. No optimizer formula, GRIDICON scoring, permissions, model-credit policy or native scraping changes are proposed.

## Independently authorized guidance repair

The current recovery message incorrectly offers “Edit mission objective.” The UI now explains that editing the objective will not clear an expired reservation. The chosen administrator receives an “Open intake recovery” link to the existing Admin control. Other users receive administrator guidance. This adds no automatic recovery or new recovery permission.

## Required verification

- Exact screenshot question yields three quoted cues and a recognized human objective; a question with missing subject/location, process questions, source-only intent, invented locations and deliberately cleared cues do not gain unsupported readiness.
- Provisional filling preserves the original question and all human edits; it grants no completed review or execution authority.
- Prompt preparation with sufficient human context skips only the redundant intake generation, still performs prompt learning/accounting, and retains uncertain IDs and historical failures.
- Reference schemas reject invalid IDs and ineligible application choices; existing quote, scope, complete-context and ownership checks remain enforced.
- Recovery remains administrator-only, expired-only, explicit and non-replaying. Desktop/mobile feedback directs the user to recovery rather than asking them to rewrite a valid objective.
- Relevant tests, all governance locks, changed-file lint and browser checks pass before commit. No publication or mission collection is implied.
