# Persona panel rules

The panel exists to pressure-test the asset from multiple buyer positions, not to impersonate real named people.

## Build the panel across these axes

- authority,
- urgency,
- incumbent alternative,
- budget tolerance,
- risk sensitivity,
- buying behavior.

## Fixed-panel contract

- Give each persona a stable ID.
- Preserve the exact same-persona panel for every revision comparison.
- Do not regenerate the panel between version A and version B.
- If persona IDs change, the comparison is invalid.

Use `scripts/validate.py` to keep the persona file well formed and `scripts/compare.py` to enforce the same-persona rule.
