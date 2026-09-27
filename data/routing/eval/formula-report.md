# Formula evaluation

Anchored full-intake formula (F2e, threshold 2.5) on lexicon `fa2d30a6ca53`: 10,000 synthetic intakes per condition, seed 11. Synthetic intakes are built from the taxonomy, so these numbers measure the lexicon and the rules, not real-world fit. Only the gold set of real past missions can approve the formula for routing.

## realistic

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 70.7% | 80.5% | 82.7% | 80.5% | 13.5% | 5.2% | 0.1% | 17.7% | 0.0% | 0.0% | 0.0% |
| without the action layer | 71.1% | 80.6% | 83.0% | 80.3% | 13.9% | 4.5% | 0.0% | 15.2% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 70.0% | 80.0% | 82.3% | 79.9% | 14.0% | 5.1% | 0.1% | 17.7% | 0.0% | 0.0% | 0.0% |
| mission wording only | 53.8% | 64.6% | 68.9% | 62.9% | 28.3% | 4.2% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## clean

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 68.1% | 77.8% | 80.8% | 76.9% | 16.4% | 5.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without the action layer | 68.4% | 77.8% | 80.9% | 76.7% | 16.7% | 4.3% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 67.5% | 77.3% | 80.4% | 76.4% | 16.8% | 5.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| mission wording only | 47.7% | 58.6% | 63.2% | 56.6% | 34.0% | 4.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## noisy

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 70.8% | 82.0% | 83.9% | 82.6% | 11.4% | 4.8% | 0.3% | 19.7% | 0.0% | 0.0% | 0.0% |
| without the action layer | 71.7% | 82.2% | 84.3% | 82.5% | 11.7% | 4.0% | 0.3% | 17.2% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 70.2% | 81.6% | 83.5% | 82.1% | 11.8% | 4.9% | 0.3% | 19.7% | 0.0% | 0.0% | 0.0% |
| mission wording only | 57.9% | 68.9% | 73.0% | 67.3% | 24.4% | 3.4% | 0.1% | 0.1% | 0.0% | 0.0% | 0.0% |

## vague wording

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 55.5% | 67.3% | 71.2% | 66.1% | 25.4% | 4.3% | 0.2% | 15.8% | 0.0% | 0.0% | 0.0% |
| without the action layer | 55.7% | 67.2% | 71.3% | 65.8% | 25.8% | 3.7% | 0.2% | 13.4% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 55.3% | 67.1% | 71.1% | 65.9% | 25.5% | 4.3% | 0.2% | 15.8% | 0.0% | 0.0% | 0.0% |
| mission wording only | 29.4% | 39.0% | 43.2% | 37.2% | 54.2% | 3.4% | 0.1% | 0.1% | 0.0% | 0.0% | 0.0% |

## held-out paraphrases only

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 53.3% | 66.3% | 69.8% | 65.7% | 24.0% | 8.3% | 0.3% | 17.5% | 0.0% | 0.0% | 0.0% |
| without the action layer | 53.6% | 66.2% | 70.0% | 65.3% | 24.7% | 6.9% | 0.2% | 15.8% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 53.3% | 66.3% | 69.8% | 65.7% | 24.0% | 8.3% | 0.3% | 17.5% | 0.0% | 0.0% | 0.0% |
| mission wording only | 26.4% | 35.7% | 39.4% | 34.2% | 54.6% | 7.3% | 0.2% | 0.1% | 0.0% | 0.0% | 0.0% |

## Properties

Violations in structural checks (each should be 0):

- determinism: 0
- monotonic toggles: 0
- unrelated attachment added: 0
- wording exclusion overridden: 0
- ablation raised score: 0
