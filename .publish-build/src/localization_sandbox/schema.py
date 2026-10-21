"""Cultural nuance lexicon schema (Step 2).

Extends the baseline VADER-compatible entry with three explicit fields required
by the objective: ``cultural_marker``, ``contextual_variance`` and
``bilingual_alignment``.  Validation runs at construction time so nothing that
would break VADER can enter the sandbox database.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Iterable, Optional


VADER_MIN = -4.0
VADER_MAX = 4.0

BASELINE_CONCEPTS: tuple[str, ...] = (
    "toxic",
    "biased",
    "misinformation",
    "disinformation",
    "sentiment_positive",
    "sentiment_negative",
    "hate",
    "conspiracy",
    "propaganda",
    "framing_hedge",
    "framing_assertive",
    "regional_defense",
    "regional_threat",
)

CULTURAL_MARKER_TAGS: tuple[str, ...] = (
    "regional_idiom",
    "localized_slang",
    "socio_political",
    "reduplication",
    "honorific",
    "circumfix_negation",
    "compound_negation",
    "diaspora",
    "code_switch",
)

FRAMEWORK_CATEGORIES: tuple[str, ...] = (
    "neutral",
    "polarization",
    "deception",
    "bias",
    "misinformation",
    "disinformation",
    "threat_or_defense",
)

ROLES: tuple[str, ...] = ("content", "booster", "diminisher", "negator")


@dataclass
class CulturalMarker:
    """Tag for regional idiom, localized slang, or socio-political indicator."""

    tag: str
    region: str
    notes: str = ""

    def __post_init__(self) -> None:
        if self.tag not in CULTURAL_MARKER_TAGS:
            raise ValueError(f"unknown cultural marker tag: {self.tag!r}")
        if not self.region.strip():
            raise ValueError("cultural marker requires a non-empty region")


@dataclass
class ContextualVariance:
    """How this token's valence flips based on cultural or geographic context."""

    baseline_valence: float
    context_shifts: dict[str, float] = field(default_factory=dict)
    confidence: float = 1.0

    def __post_init__(self) -> None:
        if not VADER_MIN <= self.baseline_valence <= VADER_MAX:
            raise ValueError(
                f"contextual variance baseline valence {self.baseline_valence} outside VADER range"
            )
        for key, value in self.context_shifts.items():
            if not VADER_MIN <= value <= VADER_MAX:
                raise ValueError(
                    f"context shift {key!r} valence {value} outside VADER range"
                )
        if not 0.0 <= self.confidence <= 1.0:
            raise ValueError("confidence must be in [0.0, 1.0]")

    def resolve(self, context: Optional[str] = None) -> float:
        if context and context in self.context_shifts:
            return self.context_shifts[context]
        return self.baseline_valence


@dataclass
class BilingualAlignment:
    """Map a low-resource lexeme to a baseline toxic/biased/misinformation concept."""

    baseline_concept: str
    source_language: str
    target_lexeme: str
    alignment_confidence: float = 1.0

    def __post_init__(self) -> None:
        if self.baseline_concept not in BASELINE_CONCEPTS:
            raise ValueError(
                f"unknown baseline concept: {self.baseline_concept!r}"
            )
        if not self.source_language.strip():
            raise ValueError("source_language required (ISO 639-3 preferred)")
        if not self.target_lexeme.strip():
            raise ValueError("target_lexeme required")
        if not 0.0 <= self.alignment_confidence <= 1.0:
            raise ValueError("alignment_confidence must be in [0.0, 1.0]")


@dataclass
class LexiconEntry:
    """Extended entry that stays VADER-compatible on the ``valence`` axis."""

    token: str
    valence: float
    language: str
    category: str
    role: str = "content"
    std: Optional[float] = None
    cultural_markers: list[CulturalMarker] = field(default_factory=list)
    contextual_variance: Optional[ContextualVariance] = None
    bilingual_alignments: list[BilingualAlignment] = field(default_factory=list)
    provenance: str = "seed"

    def __post_init__(self) -> None:
        if not self.token.strip():
            raise ValueError("token cannot be empty")
        if not VADER_MIN <= self.valence <= VADER_MAX:
            raise ValueError(
                f"valence for {self.token!r} out of VADER range: {self.valence}"
            )
        if self.role not in ROLES:
            raise ValueError(f"unknown role: {self.role!r}")
        if self.category not in FRAMEWORK_CATEGORIES:
            raise ValueError(f"unknown framework category: {self.category!r}")
        if not self.language.strip():
            raise ValueError("language required (ISO 639-3 preferred)")
        if self.std is not None and self.std < 0:
            raise ValueError("std cannot be negative")

    def to_dict(self) -> dict:
        payload = asdict(self)
        if not payload["cultural_markers"]:
            payload.pop("cultural_markers")
        if not payload["bilingual_alignments"]:
            payload.pop("bilingual_alignments")
        if payload["contextual_variance"] is None:
            payload.pop("contextual_variance")
        return payload


@dataclass
class CulturalLexicon:
    """Container for the extended schema. Loads and saves JSON."""

    entries: list[LexiconEntry] = field(default_factory=list)

    def __post_init__(self) -> None:
        seen: set[tuple[str, str]] = set()
        for entry in self.entries:
            key = (entry.language, entry.token.lower())
            if key in seen:
                raise ValueError(f"duplicate entry: {key}")
            seen.add(key)

    def add(self, entry: LexiconEntry) -> None:
        key = (entry.language, entry.token.lower())
        for existing in self.entries:
            if (existing.language, existing.token.lower()) == key:
                raise ValueError(f"duplicate entry: {key}")
        self.entries.append(entry)

    def extend(self, entries: Iterable[LexiconEntry]) -> None:
        for entry in entries:
            self.add(entry)

    def by_language(self, language: str) -> list[LexiconEntry]:
        return [entry for entry in self.entries if entry.language == language]

    def by_role(self, role: str) -> list[LexiconEntry]:
        return [entry for entry in self.entries if entry.role == role]

    def to_json_dict(self) -> dict:
        return {
            "schema_version": 1,
            "roles": list(ROLES),
            "framework_categories": list(FRAMEWORK_CATEGORIES),
            "cultural_marker_tags": list(CULTURAL_MARKER_TAGS),
            "baseline_concepts": list(BASELINE_CONCEPTS),
            "entries": [entry.to_dict() for entry in self.entries],
        }

    def save_json(self, path: str | Path) -> None:
        payload = self.to_json_dict()
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    def save_vader_text(self, path: str | Path) -> None:
        """Dump the entries in VADER's tab-separated format."""

        lines = [
            "# Cultural nuance additions for VADER — generated inside the sandbox.",
            "# Format: token<TAB>valence<TAB>std<TAB>language|category|role|markers",
            "",
        ]
        for entry in sorted(self.entries, key=lambda e: (e.language, e.token)):
            std = f"{entry.std:.3f}" if entry.std is not None else ""
            marker_tags = ",".join(m.tag for m in entry.cultural_markers) or "-"
            aux = f"{entry.language}|{entry.category}|{entry.role}|{marker_tags}"
            lines.append(f"{entry.token}\t{entry.valence:.3f}\t{std}\t{aux}")
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")

    @classmethod
    def load_json(cls, path: str | Path) -> "CulturalLexicon":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        entries: list[LexiconEntry] = []
        for row in data.get("entries", []):
            markers = [CulturalMarker(**m) for m in row.get("cultural_markers", [])]
            variance = None
            if "contextual_variance" in row:
                variance = ContextualVariance(**row["contextual_variance"])
            alignments = [
                BilingualAlignment(**a) for a in row.get("bilingual_alignments", [])
            ]
            entries.append(
                LexiconEntry(
                    token=row["token"],
                    valence=row["valence"],
                    language=row["language"],
                    category=row["category"],
                    role=row.get("role", "content"),
                    std=row.get("std"),
                    cultural_markers=markers,
                    contextual_variance=variance,
                    bilingual_alignments=alignments,
                    provenance=row.get("provenance", "seed"),
                )
            )
        return cls(entries=entries)
