# VADER news media scoring (development)

This branch extends the VADER quotation scorer for news media. It is a sub-branch of `cursor/vader-sentiment-scoring-0bd0`. Missions do not call it yet.

`scoreNewsQuotation` in `lib/tracegrid/vader/news.ts` scores one already-validated quotation from U.S. national media, foreign national media, U.S. local media, foreign local media, or media and industry journals. Those are the news categories on public page collection. The open web, social platforms, government releases, and research categories stay unscored.

The result is `neg`, `neu`, `pos`, and `compound` for that quotation. The function takes the category and the quotation. It does not fetch the article, and it does not average quotations from several outlets into a national or local mood. Compound valence is not confidence, polarization, or proof.

The lexicon was built for English social-media text. On this branch that same lexicon measures a news quotation. Slang, emoji, and capitalization rules still apply when the quotation contains them. This module does not translate, and it does not add a separate news model.
