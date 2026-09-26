# Twenty-file corpus for `src/analysis/audit.py`

This is the exact set the audit script reads. Every file is pulled from a public source. The script fails if any file is missing or its size differs.

## Data-bearing sources

| Local path | Upstream | License |
| --- | --- | --- |
| `data/fakenewscorpus/news_sample.csv` | https://github.com/several27/FakeNewsCorpus (`master/news_sample.csv`) | MIT |
| `data/political-sentiment/political_social_media.csv` | https://github.com/t-shikuro/Political-Sentiment-Analysis (`master/political_social_media.csv`) | Source of dataset: CrowdFlower / Data.world (open) |
| `data/idiap/mbfc.csv` | https://github.com/idiap/Factual-Reporting-and-Political-Bias-Web-Interactions (`main/data/mbfc.csv`) | Idiap public research release |
| `data/idiap/mbfc_raw.csv` | Same repo, `main/data/mbfc_raw.csv` | Idiap public research release |
| `data/idiap/golden_truth_dataset-bias.csv` | Same repo, `main/data/rewards/golden_truth_dataset-bias.csv` | Idiap public research release |
| `data/idiap/golden_truth_dataset-factual_reporting.csv` | Same repo, `main/data/rewards/golden_truth_dataset-factual_reporting.csv` | Idiap public research release |
| `data/rumoureval2019/stance_answer_dev.json` | https://github.com/kochkinaelena/RumourEval2019 (`master/NileTMRG_baseline/stance_answer_dev.json`) | Research use, see repo |
| `data/threat-detection/threatWords.yml` | https://github.com/anubhavsaxena14/Threat-Detection-using-Sentiment-Analysis (`master/Dicts/threatWords.yml`) | Research use, see repo |
| `data/threat-detection/Input.txt` | Same repo, `master/Input.txt` | Research use, see repo |
| `data/pheme/source-tweets.jsonl` | Distilled from https://doi.org/10.6084/m9.figshare.4010619 (PHEME rumours). English source-tweets only, downsampled to at most 4000 items with the sampler in the audit's pipeline notes. | CC BY 4.0 |

## Methodology and vocabulary sources

| Local path | Upstream |
| --- | --- |
| `data/vector/news-media-bias-README.md` | https://github.com/VectorInstitute/news-media-bias (`main/Evaluations/prompt_evaluation/bias_classification/README.md`) |
| `data/wesleyan/datasets-README.md` | https://github.com/Wesleyan-Media-Project/datasets (`main/README.md`) |
| `data/briansha/NLP-Political-Polarization-README.md` | https://github.com/briansha/NLP-Political-Polarization (`main/README.md`) |
| `data/idiap/README.md` | https://github.com/idiap/Factual-Reporting-and-Political-Bias-Web-Interactions (`main/README.md`) |
| `data/fakenewscorpus/README.md` | https://github.com/several27/FakeNewsCorpus (`master/README.md`) |
| `data/awesome-fnd/Awesome-Fake-News-Detection-README.md` | https://github.com/wangbing1416/Awesome-Fake-News-Detection (`main/README.md`) |
| `data/fourshades/FourShadesofLifeSciences-README.md` | https://github.com/EvaSeidlmayer/FourShadesofLifeSciences (`main/README.md`) |
| `data/credbank/CREDBANK-data-README.md` | https://github.com/compsocial/CREDBANK-data (`master/README.md`) |
| `data/mscproject/mscproject-README.md` | https://github.com/willferreira/mscproject (`master/README.md`) |
| `data/fever/fever-README.md` | https://github.com/awslabs/fever (`master/README.md`) |

## Manifest with sizes and hashes

- `data/awesome-fnd/Awesome-Fake-News-Detection-README.md` — 35400 bytes — `sha256:4cf2fee33a6e0ed64fd14e47e8c1a8a4ab6cbc0a123c999cc95898e4bc906816`
- `data/briansha/NLP-Political-Polarization-README.md` — 1542 bytes — `sha256:86d711b06a40db4a7ae285b7a8b183c7c23b75a7e8be2b4800a81076366c8720`
- `data/credbank/CREDBANK-data-README.md` — 5978 bytes — `sha256:1159ce09d1b4897dbb1e19aa440e7770b26f6fb88deaf3007b22f1685a9d3528`
- `data/fakenewscorpus/news_sample.csv` — 1172837 bytes — `sha256:f53cfab6dc156620fb3e2686610f2942e7684b637d0b1f05b54eecc105f0d700`
- `data/fakenewscorpus/README.md` — 5212 bytes — `sha256:88761121320ce56c5028a23dd626daf6217393249749f21d3eeb9ef1c8014f7e`
- `data/fever/fever-README.md` — 2069 bytes — `sha256:16c3a9db09f4a969b7a213783ef99fdcee53b2abda6196cd4e7cf5c713b05b16`
- `data/fourshades/FourShadesofLifeSciences-README.md` — 12124 bytes — `sha256:aa387e80dd59538b59f12d1d3439f0668bf6c051dd702564cb497f9388015c25`
- `data/idiap/golden_truth_dataset-bias.csv` — 86347 bytes — `sha256:cb604c4dd10369a32f4bde7a1e0025791371dbd7ae22beb914e4878065c1735d`
- `data/idiap/golden_truth_dataset-factual_reporting.csv` — 77927 bytes — `sha256:41ebe8db6304dfb7dad742e0cda6464f8651ea4c5073cb3c141f8ba735c182b8`
- `data/idiap/mbfc.csv` — 120045 bytes — `sha256:809912a7f567fc22c777d681640c852ed8f7df9fb5b08d6553ed7c3adbddad0a`
- `data/idiap/mbfc_raw.csv` — 402869 bytes — `sha256:d9ebb4d55d652ac4f9da89ab85d764194c71e4628082eaa7bc1baafff4e5e2eb`
- `data/idiap/README.md` — 8056 bytes — `sha256:5c178608bbde76b0963f035a5e711319b089d160f072fa8c1328f323805a8211`
- `data/mscproject/mscproject-README.md` — 9072 bytes — `sha256:db3a587e1d18a5e264b91d4aec889e74e39230f40e108385555711c17fed4088`
- `data/pheme/source-tweets.jsonl` — 831309 bytes — `sha256:eae6ff74a282f19fad24da75cad95594d88d3780d0ecd6cc7de12d4eab3c6107`
- `data/political-sentiment/political_social_media.csv` — 4322238 bytes — `sha256:758d28dd9a455dac5dd2934bee8da78bdd6c036c9622255f5525c1edfae1a610`
- `data/rumoureval2019/stance_answer_dev.json` — 45560 bytes — `sha256:50497a8a355f214b05301f770780691068bbe5a2d63252a387be12276f9a2bb9`
- `data/threat-detection/Input.txt` — 2758 bytes — `sha256:076da69eba1dbb67b7add93e32b54a2e6208e8d74a9ffa520000faff18f98cdb`
- `data/threat-detection/threatWords.yml` — 8852 bytes — `sha256:a0644e630ce990dbd3fe0abf6830aafe43a7dc145cb65f2e3a9a4f16fb5533b4`
- `data/vector/news-media-bias-README.md` — 369 bytes — `sha256:3c6a2185ded40b5683c4456db2a02452c4890614ac2147c01baef4a8b236473e`
- `data/wesleyan/datasets-README.md` — 7482 bytes — `sha256:b1e139898f06c1ff0089ece4e230ac10c10e7c872edd23e42754eca9cf0c12fc`
