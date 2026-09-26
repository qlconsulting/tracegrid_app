"""Tailored lexicon engine for TraceGrid.

Wraps the MIT-licensed VADER analyzer (Hutto & Gilbert, ICWSM 2014) and
augments it with a customizable tab-separated dictionary sourced from the
``extracted_features.json`` audit.  Applies medium-specific thresholds for
News, Social Media, and Documents.

Nothing here calls into the live TraceGrid pipeline.  Mission execution
(agent ``a12``, the Mission Conductor, and provider dispatch) does not
import from this file.
"""

from __future__ import annotations

import json
import re
from collections import defaultdict
from contextlib import contextmanager
from copy import deepcopy
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Iterator

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer


ROOT = Path(__file__).resolve().parent
DEFAULT_LEXICON = ROOT / "lexicons" / "tailored_additions.txt"
DEFAULT_FEATURES = ROOT / "analysis" / "extracted_features.json"

FRAMEWORK_CATEGORIES = (
    "neutral",
    "polarization",
    "deception",
    "bias",
    "misinformation",
    "disinformation",
    "threat_or_defense",
)

MEDIUM_THRESHOLDS = {
    # News reporting is expected to be neutral. Only strong valence flips a label.
    "news": {"positive": 0.30, "negative": -0.30, "framework_min_score": 1.0},
    # Social media expresses more valence. VADER's canonical 0.05 cutoff applies.
    "social_media": {"positive": 0.05, "negative": -0.05, "framework_min_score": 0.5},
    # Documents are formal. Only very strong signals count.
    "documents": {"positive": 0.50, "negative": -0.50, "framework_min_score": 1.5},
}


TOKEN_PATTERN = re.compile(r"[A-Za-z][A-Za-z']+")


TEMPLATE_EXCLUDE_TERMS: frozenset[str] = frozenset({
    "outlet",
    "rated",
    "factual",
    "reporting",
    "label",
    "website",
    "press",
    "freedom",
    "mixed",
    "factual reporting",
    "bias right",
    "bias left",
    "rated bias",
    "press freedom",
    "reporting label",
    "website rated",
    "com factual",
    "com factual reporting",
    "usa website",
    "factual reporting label",
    "rated bias right",
    "rated bias left",
    "bias factual reporting",
    "website rated bias",
    "com factual reporting",
    "usa website rated",
    "reporting low press",
    "factual reporting low",
    "center factual reporting",
    "right factual reporting",
    "left factual reporting",
})


@dataclass
class EngineConfig:
    lexicon_paths: list[Path] = field(default_factory=list)
    features_path: Path | None = None
    thresholds: dict = field(default_factory=lambda: deepcopy(MEDIUM_THRESHOLDS))
    max_text_length: int = 20_000
    min_margin_fraction: float = 0.0
    exclude_template_terms: bool = False
    template_exclude: frozenset[str] = field(default_factory=lambda: TEMPLATE_EXCLUDE_TERMS)


class TailoredLexiconEngine:
    """VADER + tailored dictionary + framework classifier.

    Args:
        config: Optional ``EngineConfig``.  If omitted, defaults load the
            shipped ``tailored_additions.txt`` and the audit's
            ``extracted_features.json`` when they exist.
    """

    def __init__(self, config: EngineConfig | None = None) -> None:
        self.config = config or EngineConfig()
        if not self.config.lexicon_paths and DEFAULT_LEXICON.is_file():
            self.config.lexicon_paths = [DEFAULT_LEXICON]
        if self.config.features_path is None and DEFAULT_FEATURES.is_file():
            self.config.features_path = DEFAULT_FEATURES

        self.analyzer = SentimentIntensityAnalyzer()
        self._baseline_lexicon = dict(self.analyzer.lexicon)
        self._tailored_entries: dict[str, dict] = {}
        self._framework_terms: dict[str, dict[str, float]] = {c: {} for c in FRAMEWORK_CATEGORIES}
        self._token_to_categories: dict[str, dict[str, float]] = defaultdict(dict)

        for path in self.config.lexicon_paths:
            self.extend_lexicon_from_file(path)
        if self.config.features_path is not None:
            self.load_framework_features(self.config.features_path)
        self._baseline_lexicon = dict(self.analyzer.lexicon)

    # ------------------------------------------------------------------
    # Lexicon extension
    # ------------------------------------------------------------------

    def extend_lexicon(self, entries: Iterable[dict]) -> None:
        """Add or override lexicon entries.

        Each entry is ``{"token": str, "valence": float, "std": float | None,
        "category": str | None}``.  Valence follows VADER's -4..+4 scale.
        Categories, when present, feed the framework classifier.
        """

        for entry in entries:
            token = str(entry["token"]).strip().lower()
            if not token:
                continue
            valence = float(entry["valence"])
            if not -4.0 <= valence <= 4.0:
                raise ValueError(f"valence for {token!r} out of VADER range: {valence}")
            std = entry.get("std")
            category = entry.get("category")
            self.analyzer.lexicon[token] = valence
            self._tailored_entries[token] = {
                "token": token,
                "valence": valence,
                "std": None if std is None else float(std),
                "category": category,
            }
            if category:
                if category not in FRAMEWORK_CATEGORIES:
                    raise ValueError(f"unknown framework category: {category}")
                weight = max(abs(valence), 0.5)
                self._framework_terms[category][token] = weight
                self._token_to_categories[token][category] = weight

    def extend_lexicon_from_file(self, path: str | Path) -> int:
        """Parse a tab-separated dictionary file.

        Supported formats per line:
            ``token<TAB>valence``
            ``token<TAB>valence<TAB>std``
            ``token<TAB>valence<TAB>std<TAB>category``
            ``token<TAB>valence<TAB>std<TAB>ratings_json_or_list``

        Lines starting with ``#`` and blank lines are ignored.
        """

        path = Path(path)
        added: list[dict] = []
        with path.open(encoding="utf-8") as fh:
            for line_no, raw in enumerate(fh, start=1):
                line = raw.rstrip("\n")
                if not line.strip() or line.lstrip().startswith("#"):
                    continue
                parts = line.split("\t")
                if len(parts) < 2:
                    continue
                token = parts[0].strip()
                try:
                    valence = float(parts[1].strip())
                except ValueError as err:
                    raise ValueError(
                        f"{path}:{line_no}: valence for {token!r} is not numeric"
                    ) from err
                std = None
                category: str | None = None
                if len(parts) >= 3 and parts[2].strip():
                    try:
                        std = float(parts[2].strip())
                    except ValueError:
                        std = None
                if len(parts) >= 4 and parts[3].strip():
                    slot = parts[3].strip()
                    if slot in FRAMEWORK_CATEGORIES:
                        category = slot
                added.append({"token": token, "valence": valence, "std": std, "category": category})
        self.extend_lexicon(added)
        return len(added)

    def load_framework_features(self, features_path: str | Path) -> None:
        """Load per-category term weights from ``extracted_features.json``.

        Uses the log-odds contrast when available so the classifier keys on
        terms that distinguish a category from ``neutral`` rather than on
        raw frequency.  Falls back to top TF-IDF terms otherwise.
        """

        data = json.loads(Path(features_path).read_text(encoding="utf-8"))
        contrast = data.get("variations_vs_neutral", {})
        tfidf = data.get("categories", {})

        for category in FRAMEWORK_CATEGORIES:
            terms: dict[str, float] = dict(self._framework_terms.get(category, {}))
            for entry in contrast.get(category, [])[:80]:
                term = str(entry.get("term", "")).strip().lower()
                if not term:
                    continue
                z = float(entry.get("z_score", 0.0))
                if z <= 0:
                    continue
                terms[term] = max(terms.get(term, 0.0), z)
            if not terms:
                for entry in tfidf.get(category, {}).get("top_tfidf_terms", [])[:80]:
                    term = str(entry.get("term", "")).strip().lower()
                    if not term:
                        continue
                    terms[term] = max(terms.get(term, 0.0), float(entry.get("mean_tfidf", 0.0)) * 10)
            self._framework_terms[category] = terms
            for token, weight in terms.items():
                self._token_to_categories[token][category] = max(
                    self._token_to_categories[token].get(category, 0.0), weight
                )

    # ------------------------------------------------------------------
    # Perturbation for Monte Carlo
    # ------------------------------------------------------------------

    @contextmanager
    def perturbed_valence(self, rng, std: float = 0.3, fraction: float = 0.1) -> Iterator[None]:
        """Reversible Gaussian perturbation of a random subset of tokens.

        Used by the Monte Carlo harness to simulate uncertainty in the
        underlying VADER scores.
        """

        if std <= 0 or fraction <= 0:
            yield
            return
        keys = list(self.analyzer.lexicon.keys())
        sample_size = max(1, int(len(keys) * fraction))
        indices = rng.sample(range(len(keys)), min(sample_size, len(keys)))
        snapshot: dict[str, float] = {}
        for i in indices:
            token = keys[i]
            snapshot[token] = self.analyzer.lexicon[token]
            noise = rng.gauss(0.0, std)
            perturbed = snapshot[token] + noise
            perturbed = max(-4.0, min(4.0, perturbed))
            self.analyzer.lexicon[token] = perturbed
        try:
            yield
        finally:
            for token, value in snapshot.items():
                self.analyzer.lexicon[token] = value

    def reset_lexicon(self) -> None:
        """Restore VADER's lexicon to the baseline captured at init time."""

        self.analyzer.lexicon = dict(self._baseline_lexicon)

    # ------------------------------------------------------------------
    # Scoring
    # ------------------------------------------------------------------

    def score(self, text: str, medium: str = "documents") -> dict:
        """Score a passage.

        Returns a dict with ``valid``, ``medium``, ``polarity``,
        ``sentiment``, ``framework_category``, and ``framework_scores``.
        Never raises on unusable input; sets ``valid`` false instead.
        """

        if medium not in MEDIUM_THRESHOLDS:
            raise ValueError(f"unknown medium: {medium}")
        if not isinstance(text, str) or not text.strip():
            return {
                "valid": False,
                "medium": medium,
                "reason": "empty",
                "polarity": {"neg": 0.0, "neu": 0.0, "pos": 0.0, "compound": 0.0},
                "sentiment": "neutral",
                "framework_category": "neutral",
                "framework_scores": {c: 0.0 for c in FRAMEWORK_CATEGORIES},
            }
        clipped = text[: self.config.max_text_length]
        polarity = self.analyzer.polarity_scores(clipped)
        sentiment = self._sentiment_label(polarity["compound"], medium)
        framework_scores = self._framework_scores(clipped)
        framework_category, confidence = self._pick_framework(framework_scores, medium)
        return {
            "valid": True,
            "medium": medium,
            "polarity": polarity,
            "sentiment": sentiment,
            "framework_category": framework_category,
            "framework_scores": framework_scores,
            "confidence": confidence,
        }

    def _sentiment_label(self, compound: float, medium: str) -> str:
        thresholds = self.config.thresholds[medium]
        if compound >= thresholds["positive"]:
            return "positive"
        if compound <= thresholds["negative"]:
            return "negative"
        return "neutral"

    def _framework_scores(self, text: str) -> dict[str, float]:
        tokens = [tok.lower() for tok in TOKEN_PATTERN.findall(text)]
        bigrams = [f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1)]
        trigrams = [f"{tokens[i]} {tokens[i + 1]} {tokens[i + 2]}" for i in range(len(tokens) - 2)]
        seen = tokens + bigrams + trigrams
        exclude = self.config.template_exclude if self.config.exclude_template_terms else None
        scores: dict[str, float] = {c: 0.0 for c in FRAMEWORK_CATEGORIES}
        for term in seen:
            if exclude and term in exclude:
                continue
            cats = self._token_to_categories.get(term)
            if not cats:
                continue
            for category, weight in cats.items():
                scores[category] += weight
        return {cat: round(score, 6) for cat, score in scores.items()}

    def _pick_framework(self, scores: dict[str, float], medium: str) -> tuple[str, float]:
        threshold = self.config.thresholds[medium]["framework_min_score"]
        ranked = sorted(
            scores.items(),
            key=lambda item: (-item[1], FRAMEWORK_CATEGORIES.index(item[0])),
        )
        top_cat, top_score = ranked[0]
        second_score = ranked[1][1] if len(ranked) > 1 else 0.0
        confidence = 0.0
        if top_score > 0:
            confidence = round((top_score - second_score) / top_score, 6)
        if top_score < threshold:
            return "neutral", confidence
        margin_needed = self.config.min_margin_fraction * top_score
        if margin_needed > 0 and (top_score - second_score) < margin_needed:
            return "neutral", confidence
        return top_cat, confidence

    # ------------------------------------------------------------------
    # Introspection
    # ------------------------------------------------------------------

    def summary(self) -> dict:
        return {
            "lexicon_size": len(self.analyzer.lexicon),
            "tailored_added": len(self._tailored_entries),
            "framework_term_counts": {
                cat: len(terms) for cat, terms in self._framework_terms.items()
            },
            "thresholds": self.config.thresholds,
        }
