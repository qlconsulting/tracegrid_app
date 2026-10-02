# Rewrite and rerun rules

Use a rerun to test one targeted change, not to perform a wholesale reinvention.

## Controlled revision contract

1. Keep the same-persona panel.
2. Change one variable only: headline, proof block, offer framing, CTA, price framing, or another single brief field.
3. Re-run validation and aggregation.
4. Compare the before/after runs with `scripts/compare.py`.

## Interpretation

- Killed themes are objections that disappeared under the same-persona comparison.
- Surviving themes still need work.
- Introduced themes are new risks created by the revision.

If more than one brief field changed, reject the causal claim and ask for a cleaner rerun.
