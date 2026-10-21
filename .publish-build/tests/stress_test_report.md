# TraceGrid VADER stress test report

Automatically produced by `src/simulation.py` on 2026-09-25T23:54:11.434180+00:00.
Nothing in this branch calls the live TraceGrid pipeline. Agent a12, the Mission Conductor, and provider dispatch are untouched.

## Executive summary

- Workers: 4 CPU cores
- Baseline rows: 2,000,000 at 18065 rows/s (110.71 s)
- Calibration passes: 1 (3 tailored tokens adjusted)
- Validation rows: 300,000 at 17708 rows/s (16.94 s)

### Accuracy and macro F1 with 95% bootstrap CIs

| Stage | Rows | Accuracy | Accuracy 95% CI | Macro F1 | Macro F1 95% CI |
| --- | ---: | ---: | :---: | ---: | :---: |
| baseline | 2,000,000 | 0.3661 | [0.3571, 0.3739] | 0.3413 | [0.3333, 0.3480] |
| validation | 300,000 | 0.3666 | [0.3599, 0.3741] | 0.3419 | [0.3348, 0.3491] |

### Adversarial resilience (baseline run)

| Noise mode | Rows | Accuracy | Macro F1 | Compound mean | Compound std |
| --- | ---: | ---: | ---: | ---: | ---: |
| none | 400,316 | 0.4063 | 0.3686 | +0.0910 | 0.5759 |
| typos | 319,993 | 0.2798 | 0.2713 | +0.0305 | 0.3410 |
| contradictions | 320,684 | 0.3877 | 0.3439 | -0.0081 | 0.5472 |
| allcaps_mask | 320,495 | 0.4063 | 0.3687 | +0.0848 | 0.5866 |
| extreme_negations | 319,171 | 0.4096 | 0.3710 | +0.0674 | 0.5720 |
| combined | 319,341 | 0.2967 | 0.2751 | -0.0493 | 0.4603 |

### Per-medium accuracy and macro F1

| Medium | Rows | Accuracy | Macro F1 | Compound mean | Compound std |
| --- | ---: | ---: | ---: | ---: | ---: |
| news | 667,066 | 0.3666 | 0.3419 | +0.0384 | 0.5257 |
| social_media | 666,695 | 0.3654 | 0.3404 | +0.0373 | 0.5265 |
| documents | 666,239 | 0.3663 | 0.3415 | +0.0391 | 0.5262 |

### Per-category F1 with 95% bootstrap CIs (validation)

| Category | Precision | Recall | F1 | F1 95% CI | Support |
| --- | ---: | ---: | ---: | :---: | ---: |
| neutral | 0.2521 | 0.0763 | 0.1171 | [0.1012, 0.1337] | 43,241 |
| polarization | 0.2390 | 0.7065 | 0.3572 | [0.3444, 0.3702] | 42,712 |
| deception | 0.5731 | 0.3483 | 0.4333 | [0.4139, 0.4538] | 42,886 |
| bias | 0.2945 | 0.2813 | 0.2878 | [0.2708, 0.3040] | 42,786 |
| misinformation | 0.5664 | 0.7743 | 0.6542 | [0.6404, 0.6688] | 42,869 |
| disinformation | 0.3819 | 0.1924 | 0.2559 | [0.2365, 0.2747] | 42,776 |
| threat_or_defense | 0.5982 | 0.1898 | 0.2882 | [0.2658, 0.3094] | 42,730 |

### Compound-score distribution by ground truth (validation)

| Category | Count | Mean | Std | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| neutral | 43,241 | +0.2578 | 0.4629 | -0.9395 | +0.9746 |
| polarization | 42,712 | +0.0352 | 0.5310 | -0.9559 | +0.9794 |
| deception | 42,886 | -0.0338 | 0.4933 | -0.9744 | +0.9567 |
| bias | 42,786 | +0.2525 | 0.4763 | -0.9541 | +0.9698 |
| misinformation | 42,869 | -0.0422 | 0.5048 | -0.9729 | +0.9648 |
| disinformation | 42,776 | +0.0312 | 0.5302 | -0.9753 | +0.9678 |
| threat_or_defense | 42,730 | -0.2863 | 0.5095 | -0.9858 | +0.9618 |

### Calibration adjustments

| Token | Category | Appearances | Baseline | Optimized | Agreement | Correct | Reason |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `threat` | threat_or_defense | 161,255 | -2.600 | -3.100 | 0.350 | 0.500 | under-firing agreement=0.35 correct_rate=0.50; intensified valence by +0.50 |
| `kill` | threat_or_defense | 56,530 | -3.400 | -3.900 | 0.170 | 0.303 | under-firing agreement=0.17 correct_rate=0.30; intensified valence by +0.50 |
| `terror` | threat_or_defense | 53,798 | -3.000 | -3.500 | 0.151 | 0.293 | under-firing agreement=0.15 correct_rate=0.29; intensified valence by +0.50 |

### Optimized theoretical lexicon

Full contents of `src/lexicons/tailored_additions.optimized.txt`.

```text
# Optimized VADER lexicon extension for TraceGrid.
# Auto-calibrated by src/simulation.py on 2026-09-25T23:56:04.930796+00:00.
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
conspiracy	-2.300	0.700	disinformation
disinformation	-2.700	0.600	disinformation
propaganda	-2.600	0.600	disinformation
pseudoscience	-2.400	0.600	disinformation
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
- Mean stability: 0.9273 (std 0.1008)

| Category | Samples | Mean stability | Std |
| --- | ---: | ---: | ---: |
| bias | 64 | 0.9443 | 0.0972 |
| deception | 56 | 0.9040 | 0.0931 |
| disinformation | 60 | 0.9052 | 0.1101 |
| misinformation | 58 | 0.9364 | 0.1191 |
| neutral | 64 | 0.9238 | 0.0921 |
| polarization | 43 | 0.9767 | 0.0511 |
| threat_or_defense | 55 | 0.9114 | 0.1067 |

### Confusion matrix (validation)

| GT \ Pred | neutral | polarization | deception | bias | misinformation | disinformation | threat_or_defense |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| neutral | 3,298 | 21,497 | 2,677 | 4,040 | 7,074 | 3,673 | 982 |
| polarization | 1,575 | 30,176 | 2,079 | 1,648 | 3,115 | 2,453 | 1,666 |
| deception | 1,557 | 14,174 | 14,937 | 6,368 | 2,204 | 1,778 | 1,868 |
| bias | 2,000 | 22,518 | 1,279 | 12,037 | 1,486 | 3,136 | 330 |
| misinformation | 1,493 | 4,130 | 622 | 2,650 | 33,194 | 535 | 245 |
| disinformation | 1,717 | 20,671 | 1,968 | 7,503 | 2,330 | 8,229 | 358 |
| threat_or_defense | 1,444 | 13,103 | 2,500 | 6,627 | 9,200 | 1,744 | 8,112 |

---

Reproduce with `python3 src/simulation.py --iterations 2000000 --validation-rows 300000`.
