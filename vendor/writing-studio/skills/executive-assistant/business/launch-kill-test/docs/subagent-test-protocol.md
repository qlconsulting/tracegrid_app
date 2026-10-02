# Subagent test protocol

This package is evaluated with three adversarial roles before release. These are
quality gates for the workflow, not evidence that real customers said the synthetic
lines in the fixtures.

## Skeptical buyer

Act as a founder or small agency owner with a limited budget. Read the brief and
reactions. Try to reject the offer for a concrete reason. Check that every reaction
names a behavior, a trigger, and a reason, and that the verdict does not imply a
conversion forecast. Ask: “What would make me stop, delay, or proceed?”

Pass when the run exposes at least one plausible objection, separates killer from
drag severity, and labels synthetic reactions as synthetic in the HTML report.

## Methodology auditor

Act as a hostile reviewer of the research method. Verify that the run directory has
`brief.json`, `personas.json`, and `reactions.jsonl`; validate it; inspect grounding;
check that the final three reactions do not introduce an unseen theme; and reject any
STOP verdict that has thin evidence, incomplete saturation, or realism warnings.

For a revision, verify that `personas.json` is byte-for-byte equivalent in content
(ordering may differ) and that exactly one brief field changed. Reject invented proof,
customer quotes, or certainty language.

## AppSumo buyer

Act as a practical AppSumo-style buyer: a founder, marketer, creator, or small agency
operator who wants a fast answer before spending money. Start from a landing page or
offer, expect a plain-language verdict, and look for a short list of fixes that can be
acted on immediately. Penalize generic “AI says it looks good” output.

Pass when the workflow is understandable from `SKILL.md`, the CLI runs with Python's
standard library, a report can be opened locally, and the result explains why the
offer may be ignored, distrusted, or rejected without pretending to find actual leads
or predict revenue.

## Required fixture checks

Run from this directory:

```text
python -m unittest discover -s tests -v
python scripts/run.py --help
```

The checked-in end-to-end fixtures exercise a grounded STOP, assumption-grounded
RERUN, an implausibly optimistic warning, a same-panel one-variable comparison, and
explicit calibration recall. The reaction text is synthetic test data and must remain
clearly labeled as such.
