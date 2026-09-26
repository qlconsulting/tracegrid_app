# Analysis plan — VADER lexicon research

## Objective

Turn the 16 linked sources into 20 concrete files under `/data`, then run one autonomous audit script that produces `/src/analysis/extracted_features.json`. The output supports a later VADER lexicon extension for polarization, deception, media bias, misinformation, disinformation, and defense-centric text.

Nothing here changes the live TraceGrid pipeline. The Mission Conductor, agent `a12`, and provider dispatch do not import from `src/analysis` or read from `/data`. Nothing is committed until this exercise is complete.

## Framework categories

The audit tags every text passage with one of these categories from the source label. When a source does not label individual rows, its documentation is tagged with the source's overall category. Categories are the six the user named:

| Category | Definition on this branch |
| --- | --- |
| `neutral` | Reporting labeled reliable, credible, or center-of-bias. |
| `polarization` | Text labeled left, right, extreme-left, extreme-right, or party-aligned. |
| `deception` | Text labeled fake, hoax, false, satire, or fabricated. |
| `bias` | Text labeled biased, one-sided, or with a factual-reporting failure. |
| `misinformation` | Text labeled unreliable or rumor without evidence of intent. |
| `disinformation` | Text labeled propaganda or state-controlled with evidence of intent. |
| `threat_or_defense` | Text tagged with threat or defense vocabulary from the Threat-Detection lexicon. |

## 20 files under `/data`

Ten data-bearing files plus ten methodology READMEs. Sizes are upstream sizes.

Data-bearing:

1. `data/fakenewscorpus/news_sample.csv` — 1.17 MB — labeled sample of fake, satire, bias, reliable, and political articles.
2. `data/political-sentiment/political_social_media.csv` — 4.32 MB — political tweets with sentiment and bias labels.
3. `data/idiap/mbfc.csv` — 117 KB — Media Bias/Fact Check outlet ratings.
4. `data/idiap/mbfc_raw.csv` — 393 KB — raw Media Bias/Fact Check page text.
5. `data/idiap/golden_truth_dataset-bias.csv` — 84 KB — outlet bias reward set.
6. `data/idiap/golden_truth_dataset-factual_reporting.csv` — 76 KB — outlet factual-reporting reward set.
7. `data/rumoureval2019/stance_answer_dev.json` — 44 KB — stance labels for rumor threads.
8. `data/threat-detection/threatWords.yml` — 8.6 KB — threat lexicon.
9. `data/threat-detection/Input.txt` — 2.7 KB — worked corpus for the threat model.
10. `data/pheme/source-tweets.jsonl` — extracted from the PHEME rumour figshare (10.6084/m9.figshare.4010619). Only English source-tweets are retained; reactions and non-English threads are dropped, and the file is capped at 4,000 tweets to stay well below repo size limits.

Methodology READMEs and vocabularies:

11. `data/vector/news-media-bias-README.md` — Vector Institute media-bias project.
12. `data/wesleyan/datasets-README.md` — Wesleyan Media Project political-ad datasets.
13. `data/briansha/NLP-Political-Polarization-README.md` — polarization classifier features.
14. `data/idiap/README.md` — factual reporting and political bias web interactions.
15. `data/fakenewscorpus/README.md` — FakeNewsCorpus label taxonomy.
16. `data/awesome-fnd/Awesome-Fake-News-Detection-README.md` — fake-news detection survey vocabulary.
17. `data/fourshades/FourShadesofLifeSciences-README.md` — scientific / disinformative / vernacular taxonomy for health text.
18. `data/credbank/CREDBANK-data-README.md` — credibility corpus schema.
19. `data/mscproject/mscproject-README.md` — Emergent stance-detection framing verbs.
20. `data/fever/fever-README.md` — FEVER evidence-based verification schema.

`data/SOURCES.md` records every URL, upstream size, license, and the SHA-256 of the pulled file. The script fails loudly if any of the twenty are missing so this stays reproducible.

## Script behaviour: `src/analysis/audit.py`

Runs with just Python 3.12 and `scikit-learn` from the environment. No network calls at run time. Deterministic (seeded, sorted output).

Pipeline:

1. **Ingest.** Walk `/data`, load each of the twenty files with a format-specific parser (CSV via `csv`, JSON/JSONL via `json`, YAML via a small tolerant parser, plain text and Markdown as-is). Produce a stream of `(source_id, category, text)` records where `text` is a single passage — a row, a tweet, a paragraph, or a lexicon entry.
2. **Normalize.** Lowercase for the TF-IDF pass. Strip URLs, HTML, and control characters. Keep a raw copy of each passage for the framing-verb and clickbait passes.
3. **TF-IDF and n-grams.** One `TfidfVectorizer` for unigram–trigram terms with `min_df=5`, `max_df=0.6`, `sublinear_tf=True`, and a small English stopword list. Fit once on all passages. For each of the seven categories, compute:
   - top 60 terms by mean TF-IDF within the category, and
   - top 60 terms by log-odds contrast against `neutral` with the informative Dirichlet prior from Monroe, Colaresi, and Quinn (2008). Contrast terms are what distinguishes polarized, deceptive, biased, misinformative, disinformative, or threat text from neutral reporting.
4. **Clickbait stylometry.** Per passage: exclamation count, question-mark count, ALL-CAPS token share, superlative-adjective share (`best`, `worst`, `most`, `never`, `always`), leading numeric token (`5`, `10 things`), curiosity-gap starter (`this`, `you won't believe`, `here's what`), and second-person pronoun rate. Aggregated to per-category means and standard deviations.
5. **Framing verbs.** Fixed lists that ship with the audit: `alleged`, `claims`, `reportedly`, `insists`, `admits`, `denies`, `slams`, `blasts`, `refuses`, `warns`, `threatens`, `vows`, `insinuates`, `confirms`, `announces`, `states`, `reports`, `describes`, `documents`, `verified`. The tentative set separates from the assertive set. Report per-category tentative-to-assertive ratios.
6. **Threat and defense vocabulary.** Read `data/threat-detection/threatWords.yml` at run time and augment with defense-domain seeds (`military`, `deployment`, `battalion`, `sanction`, `retaliation`, `intelligence`, `insurgent`, `counterterror`, `mobilization`). Report per-category coverage and top hits.
7. **Emit.** Write `/src/analysis/extracted_features.json`. Top-level keys are `run_metadata`, `sources` (with size and SHA-256), `corpus_stats`, `categories`, and `variations_vs_neutral`. Sort every list. Include the seven categories even when a category is empty so downstream code can rely on the shape.

The script exits non-zero on missing files, missing labels, or empty category tables so silent regressions are impossible.

## Interpretation output

`extracted_features.json` is designed to answer the framework question directly:

- `categories[c].top_tfidf_terms` shows what vocabulary defines each category.
- `variations_vs_neutral[c]` shows what a lexicon extension would need to weight up or down relative to neutral reporting. This is the concrete input to a later VADER lexicon patch.
- `categories[c].stylometry` shows whether clickbait signal, framing tone, and threat/defense vocabulary co-occur with each label.

## Deliverables at the end of this exercise

- `src/analysis/PLAN.md` — this file.
- `data/SOURCES.md` and the twenty files under `/data`.
- `src/analysis/audit.py` — the one script.
- `src/analysis/extracted_features.json` — the produced aggregate.
- One commit on `cursor/vader-lexicon-research-0bd0` and one draft pull request against `main`.

No live TraceGrid code, no lexicon file, no agent contract, and no conductor path is edited on this branch.
