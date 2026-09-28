# GRIDLOCK: learning safeguards

GRIDLOCK learns new words from mission runs so it keeps up with changing terms and realities. Learning is gated so that a mistaken, poisoned or hallucinated word cannot change a routing decision on its own. The gates follow established practice for continuously learning systems:

- **NIST AI Risk Management Framework (AI RMF 1.0):** human oversight, measurement before deployment, traceability.
- **NIST AI 100-2 (adversarial machine learning taxonomy)** and **OWASP Machine Learning Security Top 10, ML02 data poisoning:** limit what any single contributor can inject, validate data provenance, keep humans in the loop.
- **Google's "ML Test Score" (Breck et al., 2017):** regression tests and a held-out evaluation before any model change ships, versioning and rollback.

The rules live in the word and methodology policy, `data/routing/policy.json`. It sets the credibility tiers (authoritative publications, owner and analyst ratings, validated mission runs, agent output), the thresholds, the verification checklist, the self-adjustment steps each build follows, and the things GRIDLOCK never does.

## Calibration before initial implementation, then live production missions only

On 2026-09-27 the owner authorized learning from generated text to calibrate the initial model for proof of concept, before initial implementation.

- **The corpus.** `data/routing/calibration/corpus.json` holds, per capability, 14 generated asks and a vocabulary list. They were written from each capability's label and description, without consulting the held-out test phrases.
- **Calibrated terms.** GRIDLOCK derives them deterministically on every build:
  - A word or pair that recurs in at least 2 of one capability's asks and in no other capability's asks joins at 3.0; one that recurs in 3 joins at 4.0 and identifies the capability alone, like a seed.
  - A vocabulary entry joins at 3.0 when exactly one capability lists it and no other capability's asks use it.
  - A term people already placed (a seed, paraphrase, doctrinal or anti term) or a held-out test phrase is never learned.
  - The lexicon lists calibrated terms with status `calibrated`. The taxonomy's vocabulary rater abstains on them, because they exist to add words the taxonomy lacks.
- **The simulated gold set.** `data/routing/eval/gold-simulated.jsonl` holds 2,000 generated missions. It was frozen before calibration, from its own seed, in the stress mix fixed beforehand: 30% realistic, 10% noisy, 10% vague, 10% held-out paraphrases and 40% worst case. It is scored only to measure (`python3 -m mission_router.lexicon gold-sim`); tuning uses separate development samples. It stands in for the real-mission gold set until real missions exist, and it proves the model on generated missions only. Results are in `data/routing/eval/calibration-report.md`.
- **After initial implementation.** Calibration closes and the corpus is frozen. Only live production missions teach GRIDLOCK: recording a mission requires its deploy context (Netlify's `CONTEXT`), refuses deploy previews, branch deploys and local development, and the learner ignores any observation not recorded in production.

## The last validated standard

When GRIDLOCK finds that a newly surfaced word or safeguard does not meet the policy, it keeps using the last standard that did. That standard lives in `data/routing/learning/validated.json`: the thresholds it was learned under and each learned term with the rating it was validated at. Only `learn-check` writes it, and only for a set of learned terms that passed the shadow check while the safeguards held.

- **New words.** A word that meets every bar joins the built lexicon, but the router routes learned terms only from the last validated standard, never above their validated rating or the cap. Until `learn-check` passes and records it, the new word waits. If the check fails, nothing is recorded, the command exits 1, and the last validated standard stays in force.
- **Validated words.** A validated word keeps the rating it was validated at. If its support dips below the bars, for example because reruns replaced old observations, it is held at that rating and listed on the review sheet. It stays until two reviewers rate it, and their ratings decide, or until it breaks a rule it did not break before (it becomes doctrinal, curated for another capability, an anti term or a held-out phrase).
- **New safeguards.** Every build reviews the safeguards against the policy first. The code's thresholds must match the policy and stay within the limits its "never" rules and verification checklist set, even when the policy and the code agree: learned terms never decide a capability alone (`observedCap` × 0.75 stays below 2.5), at least 2 accounts support a word, no account supplies more than half of its support, and agent output counts at most half.

| Review outcome | When | What GRIDLOCK does |
| --- | --- | --- |
| Current | The policy matches the code's thresholds, within the limits. | Learns under them. |
| Last validated | A policy change failed review: the policy differs from the code, or is missing, and the code still enforces the last validated thresholds. | Does not adopt the change and keeps learning under the last validated thresholds. |
| Frozen | The code's thresholds match neither the policy nor the last validated standard, or cross a limit. | Learns nothing new and keeps serving the last validated standard's terms as they were validated. With no validated standard yet, no learned term routes. |

In both fallbacks the gate "Learning safeguards reviewed on this run" fails and says which standard is in force, so the owner sees the rejected change. To adopt a new safeguard, change the code and the policy together with the owner's approval, rebuild, and run `learn-check`: if it passes, the new thresholds and terms become the last validated standard.

## Safeguards

| Safeguard | How GRIDLOCK applies it |
| --- | --- |
| Provenance and audit | Each finished mission appends one observation to an append-only ledger (`data/routing/learning/observations.jsonl`): mission id, account as a one-way hash, time, source (owner mission or agent execution) and whether validation accepted the run. A rerun replaces its mission's earlier record instead of adding to it. |
| Data minimization | Personal data and identifiers (digits, emails, URLs, handles, domains) are never learned. Names and places the facet reader found in the mission are excluded, because they describe that mission, not how owners speak. |
| Poisoning resistance | A pair needs at least 10 supporting missions from at least 2 accounts, with 80% consistency, and no single account may supply more than half the support. |
| Hallucination resistance | Words from agent output count only when validation accepted the run, and at half weight. Learned words must appear verbatim in the text. Nothing is generated. |
| Human decisions win | A learned word never overrides a person's rating. It cannot claim a doctrinal term, a term curated for another capability, or an anti term for its capability. Held-out test phrases are refused so the evaluation stays honest. |
| Bounded influence | A learned term is capped at 3.2 on the 0-4 scale. All learned terms together add at most 2.4 to a capability, after every degree, contrast and action factor and across every field, below the 2.5 trigger, and a capability only learned terms support is never needed. So they can support a decision but never make one alone. Full weight requires two reviewer ratings on the review sheet. |
| Shadow evaluation before promotion | `python3 -m mission_router.lexicon learn-check` scores the candidate (the built lexicon's learned terms) against the last validated standard and against the lexicon without learned terms, on realistic, held-out and worst-case missions, and runs the structural property checks. A candidate that passes while the safeguards hold becomes the last validated standard. If learned terms lower exact match by more than half a point or break a property, or the safeguards are frozen, it exits 1 and the last validated standard stays in force. `--no-write` checks without recording. |
| Drift and forgetting | Every build recomputes each association from the ledger. A word that was never validated drops out as soon as its link weakens; a validated word is held at its validated rating and flagged for review, so a temporary dip cannot erase it. |
| Versioning and rollback | Every build has a lexicon version. Each decision records it together with the date of the learned standard it used. Reverting the ledger, the review sheet or `validated.json` restores the earlier behavior exactly. |

## Still to do before live learning

- Record observations from the runtime, not by hand: after QA accepts a mission, the runtime should write to a Teable table that only it can write to.
- Sign ledger entries so edits outside the runtime are detectable.
- Run `learn-check` in CI whenever the ledger changes, so a passing set is recorded as the last validated standard.
- Have the owner review learned terms on the review sheet on a set schedule.
