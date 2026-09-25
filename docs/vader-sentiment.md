# VADER quotation scoring (development)

This branch stages [VADER](https://github.com/cjhutto/vaderSentiment) so it can be developed before any mission uses it. The scorer is not called by the Mission Conductor, agent a12, or provider dispatch.

`scoreValidatedQuotation` in `lib/tracegrid/vader/quotation.ts` measures one already-validated quotation. It returns `neg`, `neu`, `pos`, and `compound` from the MIT-licensed rule lexicon, or `{ scored: false, reason: 'empty' }` when the quotation is blank. A blank quotation does not become a neutral score.

The four numbers sit beside that quotation. They are not a source, not a search, and not a substitute for a12. a12 still assesses sample, population, language, geography, duplication, and coordination. Compound valence is not confidence, polarization, or proof.

The lexicon is English social-media text. This module does not translate. Non-English quotations need a separate translation step before scoring, and that step is not part of this branch.

Lexicon files are the upstream `vader_lexicon.txt` and `emoji_utf8_lexicon.txt`. `lib/tracegrid/vader/LICENSE.txt` is the MIT license. Cite Hutto, C.J. & Gilbert, E.E. (2014), ICWSM-14, when the scores are used in research.

Later implementation can attach a score after validation accepts a quotation. That work stays off this branch until the score is kept next to the quote and source and is kept out of evidence, confidence, and a12's judgment.
