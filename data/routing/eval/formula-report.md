# Formula evaluation

Anchored full-intake formula (F2e, threshold 2.5) on lexicon `eb58c1d81014`: 3,000 synthetic intakes per condition, seed 11. Synthetic intakes are built from the taxonomy, so these numbers measure the lexicon and the rules, not real-world fit. Only the gold set of real past missions can approve the formula for routing.

## realistic

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 69.9% | 80.1% | 82.2% | 80.2% | 13.5% | 5.9% | 0.1% | 19.1% | 0.0% | 0.0% | 0.0% |
| without the action layer | 70.2% | 80.2% | 82.6% | 79.9% | 13.7% | 5.2% | 0.1% | 15.1% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 69.1% | 79.5% | 81.8% | 79.6% | 14.0% | 5.9% | 0.1% | 19.1% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 69.7% | 79.6% | 82.0% | 79.3% | 14.3% | 5.1% | 0.1% | 15.1% | 0.0% | 0.0% | 0.0% |
| mission wording only | 52.9% | 63.7% | 68.0% | 61.9% | 29.1% | 4.2% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## clean

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 68.5% | 78.3% | 81.2% | 77.5% | 16.0% | 5.1% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without the action layer | 68.8% | 78.3% | 81.3% | 77.4% | 16.2% | 4.5% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 67.9% | 77.7% | 80.7% | 77.0% | 16.5% | 5.2% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 67.7% | 77.4% | 80.5% | 76.5% | 16.9% | 4.7% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| mission wording only | 47.3% | 58.5% | 63.3% | 56.5% | 34.4% | 3.4% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

## noisy

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 70.9% | 82.5% | 83.9% | 83.7% | 10.7% | 4.4% | 0.6% | 26.5% | 0.0% | 0.0% | 0.0% |
| without the action layer | 71.5% | 82.7% | 84.3% | 83.5% | 10.9% | 3.6% | 0.6% | 24.5% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 70.4% | 82.2% | 83.6% | 83.3% | 10.9% | 4.5% | 0.6% | 26.5% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 71.0% | 81.9% | 83.6% | 82.7% | 11.5% | 4.1% | 0.6% | 21.6% | 0.0% | 0.0% | 0.0% |
| mission wording only | 58.7% | 69.1% | 73.1% | 67.6% | 24.5% | 2.3% | 0.0% | 0.2% | 0.0% | 0.0% | 0.0% |

## vague wording

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 56.7% | 69.1% | 72.8% | 68.3% | 23.0% | 5.7% | 0.3% | 20.2% | 0.0% | 0.0% | 0.0% |
| without the action layer | 57.3% | 69.1% | 72.9% | 68.0% | 23.4% | 4.9% | 0.3% | 16.5% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 56.5% | 68.9% | 72.5% | 68.1% | 23.2% | 5.7% | 0.3% | 20.2% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 55.3% | 67.5% | 71.3% | 66.4% | 24.9% | 5.0% | 0.3% | 16.2% | 0.0% | 0.0% | 0.0% |
| mission wording only | 29.3% | 39.3% | 43.5% | 37.4% | 53.6% | 4.1% | 0.1% | 0.4% | 0.0% | 0.0% | 0.0% |

## held-out paraphrases only

| Variant | exact | f1 | precision | recall | no capability | false positive without noise | hijacked by attachment | hijacked by keyword | hijacked by negated | hijacked by but | hijacked by but not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 54.7% | 68.4% | 71.4% | 68.3% | 21.4% | 9.4% | 0.8% | 24.8% | 0.0% | 0.0% | 0.0% |
| without the action layer | 55.3% | 68.3% | 71.7% | 68.0% | 22.2% | 8.2% | 0.6% | 21.8% | 0.0% | 0.0% | 0.0% |
| without doctrinal terms | 54.7% | 68.4% | 71.4% | 68.3% | 21.4% | 9.4% | 0.8% | 24.8% | 0.0% | 0.0% | 0.0% |
| without facets or spelling tolerance | 53.3% | 66.8% | 70.1% | 66.4% | 23.2% | 8.7% | 0.6% | 19.5% | 0.0% | 0.0% | 0.0% |
| mission wording only | 26.3% | 35.7% | 39.2% | 34.3% | 54.4% | 7.8% | 0.1% | 0.0% | 0.0% | 0.0% | 0.0% |

## Worst case: 3 of 5 W's only

The mission description is the only input: no focus, sources, features, targets, keywords, cues, dates or deliverable. Facet accuracy measures what the router infers for the intake.

| Variant | exact | no capability | precision | recall | deliverable accuracy | kind accuracy | media accuracy | narrowing accuracy | place accuracy | platform accuracy | recency accuracy | source accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 44.3% | 25.7% | 53.0% | 62.5% | 99.9% | 100.0% | 100.0% | 92.2% | 84.4% | 97.6% | 84.4% | 100.0% |
| without the action layer | 44.3% | 25.7% | 53.0% | 62.5% | 99.9% | 100.0% | 100.0% | 92.2% | 84.4% | 97.6% | 84.4% | 100.0% |
| without doctrinal terms | 44.3% | 25.7% | 53.0% | 62.5% | 99.9% | 100.0% | 100.0% | 92.2% | 84.4% | 97.6% | 84.4% | 100.0% |
| without facets or spelling tolerance | 41.4% | 24.5% | 51.3% | 62.5% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 13.4% | 0.0% |

## Worst case: 3 of 5 W's only, with typos and shorthand

The mission description is the only input: no focus, sources, features, targets, keywords, cues, dates or deliverable. Facet accuracy measures what the router infers for the intake.

| Variant | exact | no capability | precision | recall | deliverable accuracy | kind accuracy | media accuracy | narrowing accuracy | place accuracy | platform accuracy | recency accuracy | source accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| formula as configured | 45.3% | 27.5% | 52.8% | 61.0% | 88.4% | 100.0% | 86.7% | 84.1% | 83.6% | 94.9% | 81.8% | 82.0% |
| without the action layer | 45.4% | 27.6% | 52.8% | 61.0% | 88.4% | 100.0% | 86.7% | 84.1% | 83.6% | 94.9% | 81.8% | 82.0% |
| without doctrinal terms | 45.3% | 27.5% | 52.8% | 61.0% | 88.4% | 100.0% | 86.7% | 84.1% | 83.6% | 94.9% | 81.8% | 82.0% |
| without facets or spelling tolerance | 38.0% | 31.7% | 45.4% | 53.6% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 15.8% | 0.0% |

## Properties

Violations in structural checks (each should be 0):

- determinism: 0
- monotonic toggles: 0
- unrelated attachment added: 0
- wording exclusion overridden: 0
- ablation raised score: 1
- all caps disagreements: 7
