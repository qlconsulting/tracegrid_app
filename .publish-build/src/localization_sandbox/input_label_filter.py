"""Input-Label Filter (Step 3.3).

Prunes generated strings whose surface tokens fail to activate the intended
baseline concept, or whose tokens include a concept-conflict marker.  Runs
after :mod:`lexcgen_ctg` and before anything enters the sandbox lexicon.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

from .schema import BASELINE_CONCEPTS, LexiconEntry


TOKEN_RE = re.compile(r"[\w'\u0080-\uFFFF]+", re.UNICODE)


# Concept polarity: baseline concepts that fundamentally conflict.  A generated
# string labelled ``sentiment_positive`` that also fires ``sentiment_negative``
# or ``hate`` is filtered out because that would blind VADER's context window.
CONCEPT_CONFLICTS: dict[str, tuple[str, ...]] = {
    "sentiment_positive": ("sentiment_negative", "hate", "threat_or_defense"),
    "sentiment_negative": ("sentiment_positive",),
    "hate": ("sentiment_positive",),
    "propaganda": ("neutral",),
    "disinformation": (),
    "misinformation": (),
    "regional_threat": ("sentiment_positive",),
    "regional_defense": (),
    "toxic": ("sentiment_positive",),
    "biased": (),
    "framing_hedge": (),
    "framing_assertive": (),
}


@dataclass
class FilterOutcome:
    kept: list[str]
    rejected: list[tuple[str, str]]  # (line, reason)

    def summary(self) -> dict:
        return {
            "kept_count": len(self.kept),
            "rejected_count": len(self.rejected),
            "reject_reasons": _counts([reason for _, reason in self.rejected]),
        }


def _counts(items: Iterable[str]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for item in items:
        counts[item] = counts.get(item, 0) + 1
    return counts


def _tokens(text: str) -> list[str]:
    return [tok.lower() for tok in TOKEN_RE.findall(text)]


def filter_generated_examples(
    generated: list[str],
    baseline_concept: str,
    seed_entries: Iterable[LexiconEntry],
    target_language: str,
    min_matches: int = 1,
) -> FilterOutcome:
    if baseline_concept not in BASELINE_CONCEPTS:
        raise ValueError(f"unknown baseline concept: {baseline_concept!r}")
    matching_tokens = {
        entry.token.lower()
        for entry in seed_entries
        if entry.language == target_language
        and any(
            alignment.baseline_concept == baseline_concept
            for alignment in entry.bilingual_alignments
        )
    }
    if not matching_tokens:
        matching_tokens = {
            entry.token.lower()
            for entry in seed_entries
            if entry.language == target_language and entry.category != "neutral"
        }
    conflict_concepts = set(CONCEPT_CONFLICTS.get(baseline_concept, ()))
    conflict_tokens = {
        entry.token.lower()
        for entry in seed_entries
        if entry.language == target_language
        and any(
            alignment.baseline_concept in conflict_concepts
            for alignment in entry.bilingual_alignments
        )
    }
    kept: list[str] = []
    rejected: list[tuple[str, str]] = []
    for raw in generated:
        line = raw.strip()
        if not line:
            rejected.append((raw, "empty"))
            continue
        tokens = set(_tokens(line))
        if not tokens:
            rejected.append((line, "no_tokens"))
            continue
        overlap = tokens & matching_tokens
        if len(overlap) < min_matches:
            rejected.append((line, "no_intent_match"))
            continue
        conflict = tokens & conflict_tokens
        if conflict:
            rejected.append((line, f"concept_conflict:{'|'.join(sorted(conflict))}"))
            continue
        kept.append(line)
    return FilterOutcome(kept=kept, rejected=rejected)
