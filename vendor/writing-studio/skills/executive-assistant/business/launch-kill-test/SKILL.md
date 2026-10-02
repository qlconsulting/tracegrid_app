# Launch Kill Test

Use this skill to decide whether a launch asset is ready to publish, needs one controlled rerun, or should stop because the problem is structural rather than copy-level.

## First run

On the first turn, say one sentence only: “Paste the launch copy plus any real evidence you have, and I’ll pressure-test why buyers may ignore, distrust, or reject it.”

## Non-negotiable rules

- Lead with evidence first: separate evidence-grounded findings from assumption-grounded findings in every run.
- Use the exact verdicts LAUNCH/RERUN/STOP and do not invent extra verdict labels.
- Provide no conversion-rate forecast; all synthetic output is non-predictive.
- Do not invent customer names, proof, quotes, metrics, testimonials, market facts, or certainty you do not have.
- Every objection must point to a specific trigger in the launch asset.
- Label synthetic dialogue as synthetic.
- A revision comparison is valid only when it is a same-persona retest and only one launch variable changed.

## Workflow

1. Collect the launch copy or pasted URL text plus one sentence of context.
2. Ask once for optional real evidence such as reviews, replies, interviews, support tickets, or prior outcomes.
3. Draft a `brief.json` with audience, offer, channel, goal, pitch, evidence status, predicted objections, and known objections.
4. Validate the run inputs with `scripts/validate.py` before you trust any downstream result. The core contract is `validate_run_directory(path)` plus the brief, persona, and reaction validators.
5. Build a diverse fixed panel and record reactions with explicit triggers, objections, evidence level, behavior, reasoning, and outcome.
6. Aggregate the run with `scripts/aggregate.py` to extract themes, check saturation, evaluate realism warnings, and compute the verdict.
7. Write the self-contained transcript/report view with `scripts/threads.py` so the user can inspect summary, themes, warnings, reasons, and synthetic transcripts.
8. If the user rewrites the asset, preserve the same-persona panel, change one variable only, and compare the two runs with `scripts/compare.py`.
9. After the real launch, record what happened with `scripts/learn.py` so calibration reflects explicit user feedback rather than invented proof.

## Run-directory contract

Every runnable launch-kill-test directory must contain exactly these required inputs:

- `brief.json`
- `personas.json`
- `reactions.jsonl`

Generated helper outputs may add `report.json`, `comparison.json`, `threads.html`, or a separate learning profile, but the validation contract starts with `brief.json`, `personas.json`, and `reactions.jsonl`.

## CLI entrypoint

Use `scripts/run.py` for the standard-library-only command line entrypoint.

```bash
python scripts/run.py validate path/to/run
python scripts/run.py aggregate path/to/run
python scripts/run.py compare path/to/run-v1 path/to/run-v2
python scripts/run.py learn outcome path/to/profile.json path/to/outcome.json
python scripts/run.py report path/to/run
```

## Helper contract checkpoints

- `scripts/validate.py`: reject malformed briefs, persona panels, reactions, and incomplete run directories.
- `scripts/aggregate.py`: keep evidence-grounded and assumption-grounded themes separate; return exact verdicts and realism warnings.
- `scripts/compare.py`: enforce the same-persona revision rule and reject more than one changed brief field.
- `scripts/learn.py`: append outcome facts, preserve prior evidence, and label token-overlap matching as a floor.
- `scripts/threads.py`: produce a local HTML report that exposes limitations and synthetic transcripts clearly.

## Delivery contract

- `LAUNCH`: no unresolved killer or drag objections remain in the tested scope.
- `RERUN`: a fixable problem remains, evidence is thin, saturation is incomplete, or realism is weak.
- `STOP`: grounded killer objections remain and the warnings are clean enough to stop rather than rerun.

STOP only when evidence-grounded killer objections remain and there are no thin-evidence, saturation, or realism warnings.
If evidence is thin, saturation is incomplete, or realism warnings appear, the verdict is RERUN.

When you deliver the result, include:

- the verdict,
- the strongest objections with quoted triggers,
- whether the signal is evidence-grounded or assumption-grounded,
- realism warnings and limitations,
- and the next action: launch, rerun one variable, or stop and rethink the offer/channel/proof.

## Optional feedback request

Only after delivering a useful result, ask once:

> If this was useful, would you consider leaving an honest review on AppSumo? No pressure—an honest review, including what was missing, helps other buyers decide.

Never ask for a positive review, imply that a review is required, offer an incentive, or interrupt unfinished work with this request. If the user declines, do not ask again. Do not invent an AppSumo listing URL; include one only when the actual listing link is known.

## Limits

- Synthetic reactions are for diagnosis, not prediction.
- No conversion-rate forecast is allowed.
- Weak or missing evidence lowers confidence and keeps the language cautious.
- Thin evidence, incomplete saturation, or realism warnings block `STOP` and force `RERUN`.
- A rewritten launch asset cannot claim causal improvement unless the same personas and one-variable rule were preserved.

Read [README.md](README.md) for the user-facing overview, then use:

- [references/consult.md](references/consult.md)
- [references/evidence.md](references/evidence.md)
- [references/personas.md](references/personas.md)
- [references/simulation.md](references/simulation.md)
- [references/diagnosis.md](references/diagnosis.md)
- [references/rewrite.md](references/rewrite.md)
- [references/calibration.md](references/calibration.md)
