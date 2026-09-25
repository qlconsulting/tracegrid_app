# VADER social media scoring (development)

This branch extends the VADER quotation scorer for public social media. It is a sub-branch of `cursor/vader-sentiment-scoring-0bd0`. Missions do not call it yet.

`scoreSocialQuotation` in `lib/tracegrid/vader/social.ts` scores one already-validated post from a public social platform: Facebook, Instagram, X, Threads, Bluesky, TikTok, YouTube, LinkedIn, Reddit, Snapchat, Pinterest, Twitch, Mastodon, Weibo, VK, or LINE. Those are the same mediums as Signal Monitor and Sentiment. A post from another category, including news pages and private channels, stays unscored.

The result is `neg`, `neu`, `pos`, and `compound` for that post. The function takes the platform and the quotation. It does not read likes, shares, followers, or thread volume, and it does not search. Compound valence is not confidence, polarization, coordination, or public consensus.

The lexicon is English social-media text, which is the text this medium was built to measure. This module does not translate.
