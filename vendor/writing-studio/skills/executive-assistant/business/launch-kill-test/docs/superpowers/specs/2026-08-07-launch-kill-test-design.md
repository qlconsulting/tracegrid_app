# Launch Kill Test Design

## Market-backed product decision

The AppSumo market supports a validation product: Icanpreneur currently sells AI-led customer interviews, synthetic respondents, buyer personas, and GTM validation to entrepreneurs, marketers, and agencies, with 53 reviews and a 4.8 rating. A broad startup-validation clone would be poorly differentiated. This skill therefore focuses on a narrower, faster job: deciding whether a specific launch asset is ready to publish and identifying the buyer failure modes to fix first.

## Product promise

**Paste your launch page or offer. Find out why buyers may ignore, distrust, or reject it before you spend money promoting it.**

The skill produces a decision, not a generic critique:

- `LAUNCH` when no unresolved killer issue remains in the tested scope
- `RERUN` when a fixable issue remains and a targeted revision is required
- `STOP` when the offer has a structural proof, targeting, or channel problem that copy cannot solve

The skill never claims that synthetic reactions are statistically representative or that it can forecast conversion rates.

## User flow

1. The user provides a one-sentence situation plus the launch copy or URL text. The first release treats supplied text as the source of truth; it does not require browsing or external APIs.
2. The skill asks for optional real evidence once: reviews, replies, interview excerpts, support tickets, or prior campaign outcomes. If none is supplied, the report marks the run as assumption-grounded.
3. The skill creates a structured brief with audience, offer, channel, goal, evidence status, known objections, and predicted objections.
4. It creates a diverse fixed panel with distinct authority, urgency, incumbent, budget, risk, and behavior axes.
5. It simulates the panel through the full launch asset. Each reaction records behavior, reasoning, evidence level, the exact copy trigger, and the outcome.
6. It aggregates themes, checks thematic saturation, scores severity, and emits the verdict.
7. It writes a self-contained HTML report with the summary, evidence ledger, objections, persona transcripts, and limitations.
8. A retest reuses the same personas and changes one variable. The comparison reports killed, surviving, and introduced objections.
9. After a real launch, the user records heard objections and outcomes. The calibration script measures recall against the real feedback and stores confirmed or rejected themes for future runs.

## Reality controls

- Every discovered objection must be attributable to a quoted or referenced part of the launch asset.
- Synthetic quotations are labeled synthetic; the skill may not invent customer names, proof, metrics, or market facts.
- Evidence-grounded findings and assumption-grounded findings are reported separately.
- The skill reports no conversion-rate forecast. Any rates used internally are only behavior controls and are not shown as predictions.
- The realism check flags implausible reply or conversion behavior and refuses a confident verdict when evidence is too thin or the panel has not reached saturation.
- A retest must copy the original persona file. Regenerating the audience invalidates causal comparison.
- Calibration uses explicit user mappings when available and clearly labels token-overlap fallback as a floor, not accuracy.

## File architecture

The package is a standalone Agent Skill. Its Python helpers use the standard library only.

- `SKILL.md` — conversation contract, workflow, verdict language, and instructions for invoking helpers.
- `README.md` — AppSumo-facing explanation, first run, limitations, and examples.
- `references/consult.md` — how to guide the user and deliver the verdict.
- `references/evidence.md` — evidence hierarchy, grounding rules, and unsupported-claim handling.
- `references/personas.md` — persona axes and diversity requirements.
- `references/simulation.md` — channel-aware simulation rules and reaction schema.
- `references/diagnosis.md` — verdict and severity framework.
- `references/rewrite.md` — constrained revision workflow.
- `references/calibration.md` — real-world outcome capture and recall interpretation.
- `scripts/validate.py` — stdlib-only brief/reaction/report schema validation.
- `scripts/aggregate.py` — theme extraction from recorded reactions, saturation, severity, evidence, realism checks, and report JSON.
- `scripts/compare.py` — same-persona revision diff and one-change enforcement.
- `scripts/learn.py` — persistent profile and real-world calibration records.
- `scripts/threads.py` — self-contained HTML transcript/report viewer.
- `assets/*.json` — minimal and fully specified briefs plus a deterministic fixture.
- `tests/` — `unittest` coverage for schema validation, aggregation, comparison, calibration, and fixture end-to-end behavior.

## Error handling

- Missing or malformed brief fields produce actionable validation errors before simulation.
- Missing evidence is allowed but lowers the evidence status and confidence language.
- Missing reaction fields are rejected rather than silently scored.
- A comparison with different persona IDs, multiple changed variables, or missing baseline artifacts fails loudly.
- Calibration never overwrites prior facts; it appends a dated record and updates only explicitly confirmed or rejected themes.

## Success criteria

The first release is successful when a user can:

1. Start from one sentence and launch copy without a form-heavy setup.
2. Receive a decision-oriented report with traceable, specific objections.
3. See clear limits when the run is assumption-grounded or unrealistic.
4. Retest one revision against the identical audience and see an attributable diff.
5. Record real objections after launch and obtain a recall measurement without claiming predictive accuracy.
6. Run every helper on Python 3.11+ with no non-standard-library dependency.
