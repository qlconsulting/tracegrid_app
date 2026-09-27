# Formula evaluation

Anchored full-intake formula (F2e, threshold 2.5) on lexicon `eb58c1d81014`: 4,000 synthetic intakes per condition, seed 11. Synthetic intakes are built from the taxonomy, so these numbers measure the lexicon and the rules, not real-world fit. Only the gold set of real past missions can approve the formula for routing.

## realistic

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 69.6% | 80.1% | 82.2% | 80.2% | 13.4% | 5.8% | 0.2% | 22.0% | 0.0% | 0.0% | 0.0% |
| without the action layer | 70.0% | 80.2% | 82.6% | 80.0% | 13.7% | 5.1% | 0.2% | 18.2% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 68.8% | 79.5% | 81.7% | 79.6% | 13.9% | 5.8% | 0.2% | 22.0% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 69.3% | 79.5% | 81.9% | 79.3% | 14.3% | 5.2% | 0.2% | 17.1% | 0.0% | 0.0% | 0.0% |
| mission wording only | 52.7% | 63.7% | 68.1% | 62.0% | 29.1% | 4.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## clean

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 68.8% | 78.3% | 81.1% | 77.7% | 16.0% | 5.2% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without the action layer | 69.1% | 78.3% | 81.2% | 77.6% | 16.2% | 4.6% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 68.2% | 77.8% | 80.6% | 77.2% | 16.4% | 5.3% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 68.0% | 77.5% | 80.5% | 76.7% | 16.9% | 4.8% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| mission wording only | 47.8% | 58.9% | 63.6% | 56.9% | 33.9% | 3.6% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## noisy

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 71.2% | 82.6% | 84.0% | 83.7% | 10.6% | 4.3% | 0.6% | 25.1% | 0.0% | 0.0% | 0.0% |
| without the action layer | 71.7% | 82.7% | 84.4% | 83.5% | 10.9% | 3.7% | 0.5% | 22.7% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 70.5% | 82.3% | 83.8% | 83.2% | 10.8% | 4.4% | 0.6% | 25.1% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 71.2% | 82.1% | 83.8% | 82.7% | 11.4% | 3.8% | 0.5% | 20.5% | 0.0% | 0.0% | 0.0% |
| mission wording only | 59.0% | 69.4% | 73.3% | 67.9% | 24.3% | 2.4% | 0.1% | 0.1% | 0.0% | 0.0% | 0.0% |

## vague wording

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 57.1% | 69.4% | 73.0% | 68.6% | 22.8% | 5.5% | 0.2% | 20.5% | 0.0% | 0.0% | 0.0% |
| without the action layer | 57.6% | 69.4% | 73.1% | 68.3% | 23.2% | 4.8% | 0.2% | 17.6% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 56.9% | 69.2% | 72.7% | 68.4% | 23.0% | 5.5% | 0.2% | 20.5% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 55.8% | 67.8% | 71.6% | 66.8% | 24.7% | 4.9% | 0.2% | 16.2% | 0.0% | 0.0% | 0.0% |
| mission wording only | 29.1% | 39.2% | 43.5% | 37.4% | 53.7% | 3.9% | 0.1% | 0.3% | 0.0% | 0.0% | 0.0% |

## held-out paraphrases only

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 54.6% | 68.1% | 71.1% | 68.0% | 21.9% | 9.1% | 0.6% | 23.9% | 0.0% | 0.0% | 0.0% |
| without the action layer | 55.2% | 68.1% | 71.4% | 67.7% | 22.7% | 7.7% | 0.4% | 20.6% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 54.6% | 68.1% | 71.1% | 68.0% | 21.9% | 9.1% | 0.6% | 23.9% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 53.4% | 66.7% | 70.0% | 66.4% | 23.5% | 8.5% | 0.4% | 19.4% | 0.0% | 0.0% | 0.0% |
| mission wording only | 26.3% | 35.6% | 39.1% | 34.2% | 54.7% | 7.6% | 0.1% | 0.0% | 0.0% | 0.0% | 0.0% |

## Worst case: 3 of 5 W's only

The mission description is the only input: no focus, sources, features, targets, keywords, cues, dates or deliverable. Facet accuracy measures what the router infers for the intake.

| Variant | exact | no capability | precision | recall | deliverable accuracy | kind accuracy | media accuracy | narrowing accuracy | place accuracy | platform accuracy | recency accuracy | source accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 44.7% | 25.1% | 53.5% | 63.1% | 99.8% | 100.0% | 100.0% | 92.0% | 84.1% | 97.5% | 85.5% | 100.0% |
| without the action layer | 44.7% | 25.1% | 53.4% | 63.0% | 99.8% | 100.0% | 100.0% | 92.0% | 84.1% | 97.5% | 85.5% | 100.0% |
| without doctrinal terms | 44.7% | 25.1% | 53.5% | 63.1% | 99.8% | 100.0% | 100.0% | 92.0% | 84.1% | 97.5% | 85.5% | 100.0% |
| without facets or spelling tolerance | 41.8% | 23.6% | 51.8% | 63.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 13.7% | 0.0% |

## Worst case: 3 of 5 W's only, with typos and shorthand

The mission description is the only input: no focus, sources, features, targets, keywords, cues, dates or deliverable. Facet accuracy measures what the router infers for the intake.

| Variant | exact | no capability | precision | recall | deliverable accuracy | kind accuracy | media accuracy | narrowing accuracy | place accuracy | platform accuracy | recency accuracy | source accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 45.4% | 27.5% | 52.9% | 61.3% | 88.4% | 100.0% | 87.1% | 84.2% | 83.1% | 95.0% | 82.0% | 81.9% |
| without the action layer | 45.4% | 27.6% | 53.0% | 61.3% | 88.4% | 100.0% | 87.1% | 84.2% | 83.1% | 95.0% | 82.0% | 81.9% |
| without doctrinal terms | 45.4% | 27.5% | 52.9% | 61.3% | 88.4% | 100.0% | 87.1% | 84.2% | 83.1% | 95.0% | 82.0% | 81.9% |
| without facets or spelling tolerance | 38.2% | 31.6% | 45.6% | 53.8% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 15.6% | 0.0% |

## Properties

Violations in structural checks (each should be 0):

- determinism: 0
- monotonic toggles: 0
- unrelated attachment added: 0
- wording exclusion overridden: 0
- ablation raised score: 1
- all caps disagreements: 7
