# Simulation rules

Simulate reactions as structured buyer responses to the supplied launch asset, not as predictions of market share or future conversion.

## Reaction record

Each reaction should capture:

- `persona_id`
- `outcome`
- `behavior`
- `reasoning`
- `evidence_level`
- `trigger`
- `objections`
- optional `objection_ids`

## Constraints

- The trigger must point to the actual line, claim, proof gap, or pricing moment that caused the objection.
- Behavior text is a synthetic quote and must be labeled synthetic in the final report.
- Outcomes should feel plausible for a kill test; unrealistic positivity triggers realism warnings.
- Separate evidence-grounded themes from assumption-grounded themes during aggregation with `scripts/aggregate.py`.
