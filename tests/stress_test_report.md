# TraceGrid VADER stress test report

Automatically produced by `src/simulation.py` on 2026-09-25T23:35:29.041679+00:00.
Nothing in this branch calls the live TraceGrid pipeline. Agent a12, the Mission Conductor, and provider dispatch are untouched.

## Executive summary

- Workers: 4 CPU cores
- Baseline rows: 2,000,000 at 18538 rows/s (107.89 s)
- Calibration passes: 1 (5 tailored tokens adjusted)
- Validation rows: 300,000 at 18087 rows/s (16.59 s)

### Accuracy and macro F1 with 95% bootstrap CIs

| Stage | Rows | Accuracy | Accuracy 95% CI | Macro F1 | Macro F1 95% CI |
| --- | ---: | ---: | :---: | ---: | :---: |
| baseline | 2,000,000 | 0.3528 | [0.3454, 0.3607] | 0.3151 | [0.3087, 0.3221] |
| validation | 300,000 | 0.3532 | [0.3453, 0.3601] | 0.3159 | [0.3088, 0.3226] |

### Adversarial resilience (baseline run)

| Noise mode | Rows | Accuracy | Macro F1 | Compound mean | Compound std |
| --- | ---: | ---: | ---: | ---: | ---: |
| none | 400,316 | 0.3938 | 0.3437 | +0.0910 | 0.5759 |
| typos | 319,993 | 0.2620 | 0.2510 | +0.0305 | 0.3410 |
| contradictions | 320,684 | 0.3813 | 0.3313 | -0.0081 | 0.5472 |
| allcaps_mask | 320,495 | 0.3946 | 0.3444 | +0.0848 | 0.5866 |
| extreme_negations | 319,171 | 0.3939 | 0.3420 | +0.0674 | 0.5720 |
| combined | 319,341 | 0.2810 | 0.2488 | -0.0493 | 0.4603 |

### Per-medium accuracy and macro F1

| Medium | Rows | Accuracy | Macro F1 | Compound mean | Compound std |
| --- | ---: | ---: | ---: | ---: | ---: |
| news | 667,066 | 0.3528 | 0.3150 | +0.0384 | 0.5257 |
| social_media | 666,695 | 0.3526 | 0.3150 | +0.0373 | 0.5265 |
| documents | 666,239 | 0.3532 | 0.3153 | +0.0391 | 0.5262 |

### Per-category F1 with 95% bootstrap CIs (validation)

| Category | Precision | Recall | F1 | F1 95% CI | Support |
| --- | ---: | ---: | ---: | :---: | ---: |
| neutral | 0.2330 | 0.0331 | 0.0580 | [0.0465, 0.0717] | 43,241 |
| polarization | 0.2333 | 0.7591 | 0.3569 | [0.3440, 0.3695] | 42,712 |
| deception | 0.3927 | 0.5865 | 0.4704 | [0.4520, 0.4875] | 42,886 |
| bias | 0.2988 | 0.1954 | 0.2363 | [0.2190, 0.2564] | 42,786 |
| misinformation | 0.7715 | 0.6379 | 0.6984 | [0.6816, 0.7158] | 42,869 |
| disinformation | 0.3277 | 0.1651 | 0.2196 | [0.2016, 0.2412] | 42,776 |
| threat_or_defense | 0.7131 | 0.0975 | 0.1716 | [0.1501, 0.1889] | 42,730 |

### Compound-score distribution by ground truth (validation)

| Category | Count | Mean | Std | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| neutral | 43,241 | +0.2569 | 0.4635 | -0.9395 | +0.9746 |
| polarization | 42,712 | +0.0343 | 0.5314 | -0.9569 | +0.9794 |
| deception | 42,886 | -0.0346 | 0.4937 | -0.9744 | +0.9567 |
| bias | 42,786 | +0.2516 | 0.4769 | -0.9541 | +0.9698 |
| misinformation | 42,869 | -0.0430 | 0.5052 | -0.9729 | +0.9648 |
| disinformation | 42,776 | +0.0070 | 0.5391 | -0.9768 | +0.9678 |
| threat_or_defense | 42,730 | -0.2869 | 0.5096 | -0.9858 | +0.9618 |

### Calibration adjustments

| Token | Category | Appearances | Baseline | Optimized | Agreement | Correct | Reason |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `conspiracy` | disinformation | 65,050 | -2.300 | -2.800 | 0.265 | 0.320 | under-firing agreement=0.26 correct_rate=0.32; intensified valence toward - |
| `pseudoscience` | disinformation | 63,849 | -2.400 | -2.900 | 0.263 | 0.318 | under-firing agreement=0.26 correct_rate=0.32; intensified valence toward - |
| `threat` | threat_or_defense | 161,255 | -2.600 | -3.100 | 0.149 | 0.532 | under-firing agreement=0.15 correct_rate=0.53; intensified valence toward - |
| `kill` | threat_or_defense | 56,530 | -3.400 | -3.900 | 0.080 | 0.231 | under-firing agreement=0.08 correct_rate=0.23; intensified valence toward - |
| `terror` | threat_or_defense | 53,798 | -3.000 | -3.500 | 0.069 | 0.225 | under-firing agreement=0.07 correct_rate=0.22; intensified valence toward - |

### Optimized theoretical lexicon

Full contents of `src/lexicons/tailored_additions.optimized.txt`.

```text
# Optimized VADER lexicon extension for TraceGrid.
# Auto-calibrated by src/simulation.py on 2026-09-25T23:37:19.674937+00:00.
# Format: token<TAB>valence<TAB>std<TAB>category.

# bias
cherry-picked	-1.700	0.600	bias
editorializing	-1.000	0.500	bias
misleading	-2.400	0.700	bias
one-sided	-1.500	0.600	bias
opinion-driven	-1.100	0.500	bias
spin	-1.200	0.500	bias

# deception
alleged	-1.200	0.600	deception
allegedly	-1.100	0.600	deception
claims	-0.500	0.400	deception
insinuates	-1.300	0.600	deception
purported	-1.000	0.500	deception
reportedly	-0.300	0.400	deception
rumored	-1.100	0.500	deception
supposedly	-0.900	0.500	deception

# disinformation
astroturf	-2.500	0.600	disinformation
conspiracy	-2.800	0.700	disinformation
disinformation	-2.700	0.600	disinformation
propaganda	-2.600	0.600	disinformation
pseudoscience	-2.900	0.600	disinformation
state-controlled	-1.900	0.600	disinformation

# misinformation
breaking	-0.300	0.400	misinformation
rumor	-1.300	0.600	misinformation
speculation	-1.100	0.500	misinformation
unconfirmed	-1.000	0.500	misinformation
unverified	-1.400	0.500	misinformation
viral	-0.400	0.500	misinformation

# neutral
audited	1.200	0.500	neutral
confirmed	1.000	0.400	neutral
confirms	1.000	0.400	neutral
documented	1.100	0.500	neutral
verified	1.400	0.500	neutral

# polarization
blasts	-1.900	0.700	polarization
condemns	-1.700	0.600	polarization
denounces	-1.600	0.600	polarization
extremist	-2.200	0.700	polarization
far-left	-1.400	0.600	polarization
far-right	-1.600	0.600	polarization
hyperpartisan	-2.000	0.600	polarization
partisan	-1.200	0.500	polarization
radical	-1.400	0.700	polarization
slams	-1.800	0.700	polarization
smears	-2.400	0.700	polarization

# threat_or_defense
airstrike	-2.900	0.600	threat_or_defense
assault	-2.900	0.600	threat_or_defense
attack	-2.800	0.600	threat_or_defense
counterterror	-1.000	0.500	threat_or_defense
counterterrorism	-1.000	0.500	threat_or_defense
defense	-0.800	0.500	threat_or_defense
insurgency	-2.400	0.600	threat_or_defense
insurgent	-2.500	0.600	threat_or_defense
kill	-3.900	0.600	threat_or_defense
killed	-3.200	0.600	threat_or_defense
military	-1.200	0.600	threat_or_defense
missile	-2.400	0.600	threat_or_defense
mobilization	-1.400	0.500	threat_or_defense
retaliation	-1.900	0.600	threat_or_defense
sanction	-1.300	0.500	threat_or_defense
sanctions	-1.300	0.500	threat_or_defense
terror	-3.500	0.600	threat_or_defense
terrorism	-3.100	0.600	threat_or_defense
threat	-3.100	0.600	threat_or_defense
warhead	-2.700	0.600	threat_or_defense
```

### Classification stability under bootstrap perturbation

- Samples: 400 passages × 16 perturbations each
- Mean stability: 0.9187 (std 0.1078)

| Category | Samples | Mean stability | Std |
| --- | ---: | ---: | ---: |
| bias | 64 | 0.9355 | 0.1091 |
| deception | 56 | 0.9241 | 0.1123 |
| disinformation | 60 | 0.8969 | 0.1477 |
| misinformation | 58 | 0.9127 | 0.0986 |
| neutral | 64 | 0.9014 | 0.0976 |
| polarization | 43 | 0.9578 | 0.0650 |
| threat_or_defense | 55 | 0.9136 | 0.0896 |

### Confusion matrix (validation)

| GT \ Pred | neutral | polarization | deception | bias | misinformation | disinformation | threat_or_defense |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| neutral | 1,432 | 18,314 | 17,124 | 1,338 | 1,422 | 3,373 | 238 |
| polarization | 685 | 32,424 | 4,294 | 950 | 1,019 | 2,837 | 503 |
| deception | 777 | 10,454 | 25,152 | 3,590 | 756 | 1,609 | 548 |
| bias | 820 | 27,211 | 2,544 | 8,360 | 466 | 3,288 | 97 |
| misinformation | 861 | 7,659 | 3,079 | 2,904 | 27,347 | 857 | 162 |
| disinformation | 799 | 24,529 | 4,210 | 5,270 | 775 | 7,064 | 129 |
| threat_or_defense | 771 | 18,397 | 7,642 | 5,564 | 3,663 | 2,525 | 4,168 |

---

Reproduce with `python3 src/simulation.py --iterations 2000000 --validation-rows 300000`.
