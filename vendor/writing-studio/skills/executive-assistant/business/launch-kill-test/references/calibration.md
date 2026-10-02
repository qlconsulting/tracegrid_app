# Calibration and real outcomes

After launch, use real buyer feedback to learn where the simulation was right, wrong, or only directionally useful.

## Outcome capture

Record:

- the `run_id`,
- predicted themes,
- heard objections,
- confirmed themes,
- rejected themes.

Use `scripts/learn.py` to append the outcome, preserve prior facts, and compute recall.

## Interpretation rules

- Prefer explicit user mappings from predicted theme to heard objection.
- Token-overlap matching is only a floor for recall, not proof of accuracy.
- Confirmed and rejected themes should both stay in history when the evidence says so.
- Calibration improves future skepticism; it does not make synthetic output predictive.

Keep the language user-feedback calibrated, evidence first, and free of conversion-rate forecasts.
