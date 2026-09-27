# GRIDLOCK: learning safeguards

GRIDLOCK learns new words from mission runs so it keeps up with changing terms and realities. Learning is gated so that a mistaken, poisoned or hallucinated word cannot change a routing decision on its own. The gates follow established practice for continuously learning systems:

- **NIST AI Risk Management Framework (AI RMF 1.0):** human oversight, measurement before deployment, traceability.
- **NIST AI 100-2 (adversarial machine learning taxonomy)** and **OWASP Machine Learning Security Top 10, ML02 data poisoning:** limit what any single contributor can inject, validate data provenance, keep humans in the loop.
- **Google's "ML Test Score" (Breck et al., 2017):** regression tests and a held-out evaluation before any model change ships, versioning and rollback.

| Safeguard | How GRIDLOCK applies it |
| --- | --- |
| Provenance and audit | Each finished mission appends one observation to an append-only ledger (`data/routing/learning/observations.jsonl`): mission id, account as a one-way hash, time, source (owner mission or agent execution) and whether validation accepted the run. A rerun replaces its mission's earlier record instead of adding to it. |
| Data minimization | Personal data and identifiers (digits, emails, URLs, handles, domains) are never learned. Names and places the facet reader found in the mission are excluded, because they describe that mission, not how owners speak. |
| Poisoning resistance | A pair needs at least 10 supporting missions from at least 2 accounts, with 80% consistency, and no single account may supply more than half the support. |
| Hallucination resistance | Words from agent output count only when validation accepted the run, and at half weight. Learned words must appear verbatim in the text. Nothing is generated. |
| Human decisions win | A learned word never overrides a person's rating. It cannot claim a doctrinal term, a term curated for another capability, or an anti term for its capability. Held-out test phrases are refused so the evaluation stays honest. |
| Bounded influence | A learned term is capped at 3.2 on the 0-4 scale (2.4 after scaling, below the 2.5 trigger), so it can support a decision but never make one alone. Full weight requires two reviewer ratings on the review sheet. |
| Shadow evaluation before promotion | `python3 -m mission_router.lexicon learn-check` scores the formula with and without learned terms on realistic, held-out and worst-case missions, and runs the structural property checks. It fails, with exit code 1, if learned terms lower exact match by more than half a point or break a property. |
| Drift and forgetting | Every build recomputes each association from the ledger, so a word whose link weakens drops out on the next build. |
| Versioning and rollback | Every build has a lexicon version, which each decision records. Reverting the ledger or the review sheet restores the earlier lexicon exactly. |

## Still to do before live learning

- Record observations from the runtime, not by hand: after QA accepts a mission, the runtime should write to a Teable table that only it can write to.
- Sign ledger entries so edits outside the runtime are detectable.
- Run `learn-check` in CI whenever the ledger changes.
- Have the owner review learned terms on the review sheet on a set schedule.
