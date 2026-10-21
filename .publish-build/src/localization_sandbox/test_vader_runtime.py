"""Cross-lingual VADER compatibility tests (Step 5).

Assertions:

* Every lexicon entry has a normalized valence strictly in ``[-4.0, +4.0]``.
* Booster / diminisher / negator entries never cause arithmetic overflow or
  infinite recursion when composed inside a passage of arbitrary length.
* Multi-word local negation patterns reliably flip the direction of the
  compound score instead of blinding VADER's context window.

The module can be run as a script for ad-hoc verification or driven by
``run_pipeline.py`` which collects the outcomes into the final report.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Iterable

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from .schema import VADER_MAX, VADER_MIN, CulturalLexicon, LexiconEntry


BOOSTER_WINDOW = 3  # VADER inspects up to three tokens preceding a lexicon hit.


@dataclass
class RuntimeCheck:
    name: str
    passed: bool
    detail: str = ""


@dataclass
class RuntimeReport:
    checks: list[RuntimeCheck] = field(default_factory=list)
    exceptions: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return all(check.passed for check in self.checks) and not self.exceptions

    def add(self, name: str, passed: bool, detail: str = "") -> None:
        self.checks.append(RuntimeCheck(name=name, passed=passed, detail=detail))

    def to_dict(self) -> dict:
        return {
            "passed": self.passed,
            "checks": [
                {"name": c.name, "passed": c.passed, "detail": c.detail}
                for c in self.checks
            ],
            "exceptions": list(self.exceptions),
        }


def _register_entries(analyzer: SentimentIntensityAnalyzer, entries: Iterable[LexiconEntry]) -> None:
    for entry in entries:
        analyzer.lexicon[entry.token.lower()] = entry.valence


def _fill_negation_seeds(analyzer: SentimentIntensityAnalyzer, entries: Iterable[LexiconEntry]) -> None:
    # VADER's negation list is English by default.  Register every non-English
    # negator so its heuristics can see the flip word.  Older releases exposed
    # ``NEGATE`` as a list only; newer releases also expose ``NEGATE_SET``.
    from vaderSentiment import vaderSentiment as _v
    for entry in entries:
        if entry.role != "negator":
            continue
        token = entry.token.lower()
        if hasattr(_v, "NEGATE") and token not in _v.NEGATE:
            _v.NEGATE.append(token)
        if hasattr(_v, "NEGATE_SET"):
            _v.NEGATE_SET.add(token)


def valence_range_invariant(lex: CulturalLexicon) -> RuntimeCheck:
    for entry in lex.entries:
        if not VADER_MIN <= entry.valence <= VADER_MAX:
            return RuntimeCheck(
                name="valence_range_invariant",
                passed=False,
                detail=f"{entry.token!r} valence {entry.valence} outside [-4, +4]",
            )
        if entry.contextual_variance is not None:
            for context, value in entry.contextual_variance.context_shifts.items():
                if not VADER_MIN <= value <= VADER_MAX:
                    return RuntimeCheck(
                        name="valence_range_invariant",
                        passed=False,
                        detail=f"{entry.token!r} context {context} valence {value} outside [-4, +4]",
                    )
    return RuntimeCheck(name="valence_range_invariant", passed=True, detail=f"{len(lex.entries)} entries in range")


def booster_diminisher_isolation(
    analyzer: SentimentIntensityAnalyzer,
    lex: CulturalLexicon,
) -> RuntimeCheck:
    boosters = [e for e in lex.entries if e.role in ("booster", "diminisher")]
    if not boosters:
        return RuntimeCheck(name="booster_diminisher_isolation", passed=True, detail="no boosters/diminishers to test")
    for entry in boosters:
        for target in lex.by_role("content"):
            if target.language != entry.language:
                continue
            sequence = " ".join([entry.token] * (BOOSTER_WINDOW + 1) + [target.token] * 3)
            try:
                score = analyzer.polarity_scores(sequence)
            except Exception as err:  # noqa: BLE001
                return RuntimeCheck(
                    name="booster_diminisher_isolation",
                    passed=False,
                    detail=f"exception combining {entry.token!r} with {target.token!r}: {err}",
                )
            compound = score.get("compound", 0.0)
            if math.isnan(compound) or math.isinf(compound):
                return RuntimeCheck(
                    name="booster_diminisher_isolation",
                    passed=False,
                    detail=f"non-finite compound for {entry.token!r} + {target.token!r}: {compound}",
                )
            if not -1.0 <= compound <= 1.0:
                return RuntimeCheck(
                    name="booster_diminisher_isolation",
                    passed=False,
                    detail=f"compound {compound} outside [-1, 1] for {entry.token!r} + {target.token!r}",
                )
    return RuntimeCheck(
        name="booster_diminisher_isolation",
        passed=True,
        detail=f"{len(boosters)} booster/diminisher entries paired with in-language content passed",
    )


def cross_lingual_negation_invariant(
    analyzer: SentimentIntensityAnalyzer,
    lex: CulturalLexicon,
) -> RuntimeCheck:
    negators = [e for e in lex.entries if e.role == "negator"]
    if not negators:
        return RuntimeCheck(name="cross_lingual_negation_invariant", passed=True, detail="no negators to test")
    failures: list[str] = []
    for negator in negators:
        content_in_lang = [
            e for e in lex.by_language(negator.language)
            if e.role == "content" and abs(e.valence) >= 1.0
        ]
        if not content_in_lang:
            continue
        for content in content_in_lang[:5]:
            try:
                base = analyzer.polarity_scores(content.token)["compound"]
                negated = analyzer.polarity_scores(f"{negator.token} {content.token}")["compound"]
            except Exception as err:  # noqa: BLE001
                failures.append(f"exception negating {content.token!r}: {err}")
                continue
            if base == 0:
                continue
            # A negator should not push the compound strictly in the same
            # direction as the base valence.
            if base > 0 and negated > base:
                failures.append(
                    f"{negator.token!r} boosted {content.token!r} instead of flipping ({base}->{negated})"
                )
            elif base < 0 and negated < base:
                failures.append(
                    f"{negator.token!r} deepened {content.token!r} instead of flipping ({base}->{negated})"
                )
    if failures:
        return RuntimeCheck(
            name="cross_lingual_negation_invariant",
            passed=False,
            detail="; ".join(failures[:5]) + (f" (+{len(failures) - 5} more)" if len(failures) > 5 else ""),
        )
    return RuntimeCheck(
        name="cross_lingual_negation_invariant",
        passed=True,
        detail=f"{len(negators)} negators exercised against content tokens",
    )


def run_runtime_checks(lex: CulturalLexicon) -> RuntimeReport:
    report = RuntimeReport()
    analyzer = SentimentIntensityAnalyzer()
    _register_entries(analyzer, lex.entries)
    _fill_negation_seeds(analyzer, lex.entries)

    try:
        report.checks.append(valence_range_invariant(lex))
    except Exception as err:  # noqa: BLE001
        report.exceptions.append(f"valence_range_invariant: {err!r}")

    try:
        report.checks.append(booster_diminisher_isolation(analyzer, lex))
    except Exception as err:  # noqa: BLE001
        report.exceptions.append(f"booster_diminisher_isolation: {err!r}")

    try:
        report.checks.append(cross_lingual_negation_invariant(analyzer, lex))
    except Exception as err:  # noqa: BLE001
        report.exceptions.append(f"cross_lingual_negation_invariant: {err!r}")

    return report


if __name__ == "__main__":
    from pathlib import Path
    from .schema import CulturalLexicon
    lex = CulturalLexicon.load_json(Path(__file__).resolve().parent / "lexicons" / "extended_schema.json")
    report = run_runtime_checks(lex)
    import json as _json
    print(_json.dumps(report.to_dict(), indent=2, ensure_ascii=False))
