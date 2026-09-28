# GRIDLOCK calibration on generated text (proof of concept)

Lexicon `8ce9f09e4059`, 2026-09-27. The owner authorized learning from generated text to calibrate the initial model before initial implementation (`data/routing/policy.json`, `calibration`).

## Result: the simulated Gold State is not met yet

The frozen simulated gold set, 2,000 generated missions, scores **71.35% exact** against the 75% target. It scored 61.5% before calibration.

| Condition | Missions | Before | After |
| --- | --- | --- | --- |
| Realistic | 600 | 67.7% | 72.2% |
| Noisy | 200 | 70.0% | 74.0% |
| Vague wording | 200 | 56.5% | 64.0% |
| Held-out paraphrases only | 200 | 59.0% | 71.5% |
| Worst case: 3 of 5 W's only | 400 | 59.0% | 73.8% |
| Worst case with typos and shorthand | 400 | 54.2% | 70.0% |

The 5-million-mission simulation in the same mix (`simulation.json`) agrees: **71.5% exact**. The previous run scored 57.6%, but it used the old answer key, so part of the worst-case gain there comes from the key correction described below.

## Protocol

- **Frozen gold set.** It was generated once from its own seed (20260927), in the stress mix fixed before calibration: 30% realistic, 10% noisy, 10% vague, 10% held-out paraphrases and 40% worst case. It was frozen before any calibration change and scored twice, before and after.
- **Tuning.** Every tuning decision used separate development samples in the same mix (seed 555).
- **Independent corpus.** The calibration corpus was written from capability labels and descriptions, without consulting the held-out test phrases. One exception: a debugging printout of development failures showed five held-out phrasings. No term was added because of them.

## What changed, measured on the development sample

| Change | Development exact |
| --- | --- |
| Before calibration, after the seed and answer-key corrections | 61.6% |
| Calibration asks: words recurring in one capability's asks (56 terms) | +4.0 |
| Phrase containment: a multi-word term claims its words | +1.7 |
| Calibration vocabulary, two batches (766 calibrated terms in all) | +2.7, then +1.0 |
| Verb forms of lexicon words | +0.3 |
| **Final** | **70.8%** (gold 71.35%) |

The corrections behind the first row:

- **Instagram and TikTok** were seeds for creator analytics. They now route to social research, like Twitter and Reddit.
- **Bare format nouns** (reel, clip, short video, recording, podcast) no longer imply video production or transcription.
- **The answer key** now includes social research when a mission names a social platform or social media.

## Measured and rejected

- **Counting single-occurrence words (286 terms): 52.4%.** Everyday words from the asks (board, client, office, reputation) became decisive and hijacked full missions.
- **Adding taxonomy text to the corpus: 60.0%.** Fragments of multi-word seeds are too generic on their own.
- **A nearest-capability fallback: 74.0% on the development sample.** It proposed the most similar capability whenever nothing reached the threshold. It would also attach a capability to 76% (457 of 600) of missions that must route nothing: maneuver tasks and mission-order structure. The simulated gold set has no such missions, so the gain would be unearned.
- **Always masking entity names: +0.5 points.** Not worth a riskier masking rule.

## Why it stops short

- **Seed-phrased asks.** Worst-case missions asked with a lexicon seed are 97.5% exact.
- **Unseen paraphrases.** Worst-case missions phrased with an unseen paraphrase are recognized about 40% of the time, up from 27%.
- **Vague missions.** They often name no capability at all, only a collection focus that covers a whole domain.

GRIDLOCK is lexical and deterministic by design, so it generalizes only through vocabulary. Learned words may support a decision but never make one alone. More generated vocabulary now brings diminishing returns.

## What would close the gap (owner decisions)

- Review the calibrated terms and the review sheet (1,060 rows); two reviewers' ratings decide a pair.
- Go live and let production missions teach GRIDLOCK, within the learning safeguards.
- Add more generated vocabulary (diminishing returns).
- Choose a different gold mix. That would be a change to the gate, so it was not applied.

## Limits of this evidence

The corpus and the held-out phrases were both generated. The simulated gold set therefore proves the formula and the lexicon on generated missions, not real-world accuracy. Real missions labelled by the owner remain the only real-world test.
