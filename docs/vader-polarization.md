# VADER polarization review (development)

This branch extends the VADER quotation scorer for polarization. It is a sub-branch of `cursor/vader-sentiment-scoring-0bd0`. Missions do not call it yet.

`preparePolarization` in `lib/tracegrid/vader/polarization.ts` lines up already-validated quotations. Each kept quotation still has its own `neg`, `neu`, `pos`, and `compound`. Those numbers stay on the quotation. They are not turned into a polarization score.

A set with no usable text is empty. A single quotation is isolated disagreement, which is not polarization. Two or more quotations are ready for a later distinction, and every distinction stays unset:

- disagreement
- competing narratives
- ideological division
- coordinated influence
- emotional intensity
- polarized engagement
- actual social or political polarization

The function does not read engagement, so high engagement cannot be treated as polarization. It does not judge coordination, sample, population, language, geography, or duplication. a12 and local reasoning still make that judgment. This module does not search and does not translate.
