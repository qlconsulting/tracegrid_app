# VADER cultural nuance stress test report

Generated inside the sandbox on 2026-09-26T00:05:12.369154+00:00.  No production module imports from this folder.

## Executive summary

- Sandbox lexicon size: 64 entries across 19 languages
- Benchmark families: 3
- Benchmark samples ingested: 36
- Token match rate: 32 / 36 = 0.8889
- Runtime checks: 3 / 3 passed; exceptions: 0
- Perturbation records: 165 across 16 languages
- Out-of-bounds VADER outputs: 0
- **Logic Integrity Flag: PASS**

## Token match rate

| Family | Samples | Activated | Rate |
| --- | ---: | ---: | ---: |
| Afroasiatic and Niger-Congo | 12 | 11 | 0.9167 |
| Austronesian | 12 | 9 | 0.7500 |
| Uralic and other agglutinative | 12 | 12 | 1.0000 |

### Per-language activation

| Language | Family | Samples | Activated | Rate |
| --- | --- | ---: | ---: | ---: |
| amh | Afroasiatic and Niger-Congo | 2 | 1 | 0.5000 |
| hau | Afroasiatic and Niger-Congo | 3 | 3 | 1.0000 |
| ibo | Afroasiatic and Niger-Congo | 1 | 1 | 1.0000 |
| swa | Afroasiatic and Niger-Congo | 3 | 3 | 1.0000 |
| wol | Afroasiatic and Niger-Congo | 1 | 1 | 1.0000 |
| yor | Afroasiatic and Niger-Congo | 2 | 2 | 1.0000 |
| ace | Austronesian | 1 | 1 | 1.0000 |
| ban | Austronesian | 2 | 2 | 1.0000 |
| bug | Austronesian | 1 | 0 | 0.0000 |
| ind | Austronesian | 2 | 1 | 0.5000 |
| jav | Austronesian | 3 | 3 | 1.0000 |
| min | Austronesian | 1 | 1 | 1.0000 |
| sun | Austronesian | 2 | 1 | 0.5000 |
| est | Uralic and other agglutinative | 2 | 2 | 1.0000 |
| fin | Uralic and other agglutinative | 3 | 3 | 1.0000 |
| kal | Uralic and other agglutinative | 1 | 1 | 1.0000 |
| mhr | Uralic and other agglutinative | 1 | 1 | 1.0000 |
| sme | Uralic and other agglutinative | 3 | 3 | 1.0000 |
| tur | Uralic and other agglutinative | 2 | 2 | 1.0000 |

## Compound score stability (permutation testing)

| Language | Family | Records | Mean Δ compound | Std Δ compound | Mean variance | Direction consistency | OOB hits |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| amh | Afroasiatic and Niger-Congo | 10 | -0.5792 | 0.3760 | 0.0747 | 0.8000 | 0 |
| ban | Austronesian | 10 | -0.6049 | 0.0615 | 0.0031 | 1.0000 | 0 |
| est | Uralic and other agglutinative | 10 | -0.7093 | 0.1513 | 0.0206 | 1.0000 | 0 |
| fin | Uralic and other agglutinative | 15 | -0.7142 | 0.1076 | 0.0102 | 1.0000 | 0 |
| hau | Afroasiatic and Niger-Congo | 15 | -0.4335 | 0.5747 | 0.3064 | 0.6000 | 0 |
| ibo | Afroasiatic and Niger-Congo | 5 | +0.7717 | 0.0000 | 0.0000 | 1.0000 | 0 |
| ind | Austronesian | 10 | -0.0627 | 0.4049 | 0.1023 | 1.0000 | 0 |
| jav | Austronesian | 15 | +0.2753 | 0.4041 | 0.1254 | 0.7333 | 0 |
| kal | Uralic and other agglutinative | 5 | +0.7783 | 0.0000 | 0.0000 | 1.0000 | 0 |
| mhr | Uralic and other agglutinative | 5 | +0.7783 | 0.0000 | 0.0000 | 1.0000 | 0 |
| sme | Uralic and other agglutinative | 15 | +0.2936 | 0.4975 | 0.2269 | 0.4000 | 0 |
| sun | Austronesian | 10 | -0.2104 | 0.1136 | 0.0116 | 1.0000 | 0 |
| swa | Afroasiatic and Niger-Congo | 15 | +0.4703 | 0.3195 | 0.0767 | 0.9333 | 0 |
| tur | Uralic and other agglutinative | 10 | -0.3110 | 0.5325 | 0.2291 | 0.8000 | 0 |
| wol | Afroasiatic and Niger-Congo | 5 | +0.1936 | 0.3747 | 0.0000 | 1.0000 | 0 |
| yor | Afroasiatic and Niger-Congo | 10 | -0.7611 | 0.0543 | 0.0027 | 1.0000 | 0 |

### Aggregate by family

| Family | Records | Mean Δ | Std Δ | Direction consistency | OOB hits |
| --- | ---: | ---: | ---: | ---: | ---: |
| Afroasiatic and Niger-Congo | 60 | -0.1337 | 0.6547 | 0.8500 | 0 |
| Austronesian | 45 | -0.1034 | 0.4449 | 0.9111 | 0 |
| Uralic and other agglutinative | 60 | -0.1455 | 0.6653 | 0.8167 | 0 |

## VADER runtime invariants

- **valence_range_invariant: PASS** — 64 entries in range
- **booster_diminisher_isolation: PASS** — 14 booster/diminisher entries paired with in-language content passed
- **cross_lingual_negation_invariant: PASS** — 8 negators exercised against content tokens

## Lexicon-conditioned generation audit

Every entry below is a CTG batch produced through `lexcgen_ctg.py`. When `LEXCGEN_LLM_KEY` is unset the sandbox falls back to a deterministic synthesizer so the pipeline still runs offline; the `provenance` column shows which path was taken.

| Language | Concept | Provenance | Generated | Kept after filter | Reject reasons |
| --- | --- | --- | ---: | ---: | --- |
| ace | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| ace | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| ace | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| amh | disinformation | fallback | 8 | 7 | no_intent_match:1 |
| amh | regional_threat | fallback | 8 | 8 | (none) |
| amh | sentiment_negative | fallback | 8 | 8 | (none) |
| ban | disinformation | fallback | 8 | 5 | no_intent_match:3 |
| ban | regional_threat | fallback | 8 | 7 | no_intent_match:1 |
| ban | sentiment_negative | fallback | 8 | 6 | no_intent_match:2 |
| bug | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| bug | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| bug | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| est | disinformation | fallback | 8 | 7 | no_intent_match:1 |
| est | regional_threat | fallback | 8 | 6 | no_intent_match:2 |
| est | sentiment_negative | fallback | 8 | 5 | no_intent_match:3 |
| fin | disinformation | fallback | 8 | 5 | no_intent_match:3 |
| fin | regional_threat | fallback | 8 | 5 | no_intent_match:3 |
| fin | sentiment_negative | fallback | 8 | 4 | no_intent_match:4 |
| hau | disinformation | fallback | 8 | 3 | no_intent_match:5 |
| hau | regional_threat | fallback | 8 | 4 | concept_conflict:daɗi:4 |
| hau | sentiment_negative | fallback | 8 | 3 | concept_conflict:daɗi:5 |
| ibo | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| ibo | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| ibo | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| ind | disinformation | fallback | 8 | 6 | no_intent_match:2 |
| ind | regional_threat | fallback | 8 | 6 | no_intent_match:2 |
| ind | sentiment_negative | fallback | 8 | 7 | no_intent_match:1 |
| jav | disinformation | fallback | 8 | 6 | no_intent_match:2 |
| jav | regional_threat | fallback | 8 | 4 | concept_conflict:seneng:2, no_intent_match:2 |
| jav | sentiment_negative | fallback | 8 | 3 | concept_conflict:seneng:2, no_intent_match:3 |
| kal | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| kal | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| kal | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| mhr | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| mhr | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| mhr | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| min | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| min | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| min | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| sme | disinformation | fallback | 8 | 4 | no_intent_match:4 |
| sme | regional_threat | fallback | 8 | 1 | concept_conflict:liegga:3, no_intent_match:4 |
| sme | sentiment_negative | fallback | 8 | 0 | concept_conflict:liegga:3, no_intent_match:5 |
| sun | disinformation | fallback | 8 | 0 | no_intent_match:8 |
| sun | regional_threat | fallback | 8 | 0 | no_intent_match:8 |
| sun | sentiment_negative | fallback | 8 | 0 | no_intent_match:8 |
| swa | disinformation | fallback | 8 | 7 | no_intent_match:1 |
| swa | regional_threat | fallback | 8 | 4 | no_intent_match:4 |
| swa | sentiment_negative | fallback | 8 | 5 | no_intent_match:3 |
| tur | disinformation | fallback | 8 | 6 | no_intent_match:2 |
| tur | regional_threat | fallback | 8 | 8 | (none) |
| tur | sentiment_negative | fallback | 8 | 6 | no_intent_match:2 |
| wol | disinformation | fallback | 8 | 4 | no_intent_match:4 |
| wol | regional_threat | fallback | 8 | 7 | no_intent_match:1 |
| wol | sentiment_negative | fallback | 8 | 5 | no_intent_match:3 |
| yor | disinformation | fallback | 8 | 3 | no_intent_match:5 |
| yor | regional_threat | fallback | 8 | 6 | no_intent_match:2 |
| yor | sentiment_negative | fallback | 8 | 7 | no_intent_match:1 |

## Reproduction

```bash
pip install vaderSentiment
python3 -m src.localization_sandbox.run_pipeline
```

Set `LEXCGEN_LLM_KEY` and `LEXCGEN_LLM_URL` to route CTG through an OpenAI-compatible endpoint.  The sandbox pipeline reads no repo secrets and touches nothing outside `src/localization_sandbox/`.
