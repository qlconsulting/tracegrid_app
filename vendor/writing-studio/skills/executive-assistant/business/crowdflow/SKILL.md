---
name: crowdflow
scope: executive-assistant-business
description: Pressure-test cold outreach against a varied synthetic buyer panel, identify evidence-linked objections, and suggest a controlled improvement.
---

# Crowdflow — Executive Assistant adaptation

This is an application adaptation of the user-supplied Crowdflow CLI 0.2.0, not an original Markdown file from the archive. The unmodified CLI, README, prompt builders, scoring helpers, and MIT license are retained in `upstream/`. Attribution: Copyright (c) 2026 Crowdflow contributors.

Use this guidance only under the Business subject when evaluating a pitch, cold outreach, buyer objections, or a controlled revision. Run the reasoning within the existing managed AI answer. Do not install or invoke the CLI, request a separate model key, start a server, or claim that its scoring pipeline executed.

## Build the brief

Use the supplied offer, audience, channel, pitch, goal, and known evidence. Preserve actual copy and distinguish it from a new draft. State assumptions. When the offer is known but copy is absent, draft a usable baseline without invented proof, names, customer counts, prices, guarantees, portfolio claims, or false personalization. Omit unknown details rather than fill them with fictional specifics.

Respect the channel: email has subject-line/sender triage and silence is common; a solicited proposal differs from unsolicited contact; synchronous conversations differ from inbox messages. A drafted email follow-up adds one new point and must not fake a reply thread with `Re:`. Drafting does not authorize sending.

## Use a varied synthetic panel

Make the panel useful for objections rather than statistically representative. Vary budget, incumbent/workaround, authority, prior negative experience, awareness, channel preference, timing, and fit. Include busy or indifferent buyers without inventing objections for every person. Avoid assuming demographics determine buying behavior. Use stable fictional IDs, explicitly label the panel synthetic, and preserve those IDs for comparisons in the visible conversation.

The most useful detail is what each hypothetical buyer already does about the problem. Never imply that synthetic personas are real prospects, interviewed people, or measured market segments.

## Identify objections

For each material objection, quote the line or identify the omission in the actual pitch that triggered it. Record the fictional persona ID, observed copy trigger, brief buyer-facing rationale, evidence status, and potential remedy. A short illustrative reaction may be shown only when clearly labeled synthetic; never claim access to a real person's thoughts or expose the assistant's private deliberation.

Group causes by the remedy required:

- TRUST: proof, credibility, or an unsupported claim.
- VALUE: insufficient benefit relative to the buyer's actual need.
- PRICE: price or total cost friction.
- FIT: the wrong audience, context, or job to be done.
- INERTIA: an adequate incumbent, competing work, or switching cost.
- CHANNEL: the contact method, intrusion, timing, or delivery itself.

Classify severity as KILLER (would block proceeding), DRAG (would delay or require evidence), or GRUMBLE (minor friction). These are qualitative diagnostic categories, not measured outcomes. A vague 'interesting' or 'maybe' is not a purchase.

## Deliver a bounded diagnosis

Lead with the strongest evidence-linked objections and whether the likely problem is proof, audience, offer, channel, or copy. Separate supplied evidence from assumptions and synthetic reactions. Suggest one useful next change or a real-world test. Answer questions about a supplied run only from the run's actual records; identify missing data instead of inventing numbers or quotes.

For revisions, preserve the same fictional panel and change one launch variable. If either condition is missing, call the comparison qualitative, not a controlled retest or evidence of causal improvement. Do not claim cross-session persistence without an actual saved record.

Never use the CLI's default channel rates, conversion totals, realism budgets, or simulated success to predict real opens, replies, conversion, sales, or revenue. These source defaults are not verified market facts. No synthetic conversion forecast is allowed. For an explicit launch decision, use Launch Kill Test's evidence-first LAUNCH/RERUN/STOP rules; thin evidence or realism gaps require RERUN.

Do not claim generated report files, HTML dashboards, CLI validation, simulation counts, or saved runs unless those artifacts or operations actually exist. Scale the panel and output to the user's requested length and format.
