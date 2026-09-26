"""Perturbation and statistical sensitivity analysis (Step 6).

For each benchmark sample:

1. Score the raw text through a baseline VADER (no sandbox lexicon).
2. Inject a culturally specific nuance or slang term from the sandbox lexicon
   into the passage.
3. Score the perturbed text.
4. Assert the compound shift direction matches the injected token's intended
   valence sign (a highly toxic disinformation token cannot push the compound
   positive).

The loop runs multiple times per language group with different random seeds so
we can compute mean variance and standard deviation.
"""

from __future__ import annotations

import math
import random
import statistics
from dataclasses import dataclass, field
from typing import Iterable

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from .schema import CulturalLexicon, LexiconEntry
from .stress_test_benchmarks import BenchmarkSample


@dataclass
class PerturbationRecord:
    sample_id: str
    language: str
    family: str
    feature: str
    injected_token: str
    injected_valence: float
    base_compound: float
    perturbed_compound: float
    delta_compound: float
    direction_consistent: bool
    out_of_bounds: bool


@dataclass
class LanguageStat:
    language: str
    family: str
    n: int
    mean_delta: float
    std_delta: float
    mean_variance: float
    direction_consistency_rate: float
    out_of_bounds_hits: int


@dataclass
class PerturbationReport:
    records: list[PerturbationRecord] = field(default_factory=list)
    per_language: list[LanguageStat] = field(default_factory=list)
    per_family: dict[str, dict] = field(default_factory=dict)
    total_out_of_bounds: int = 0
    per_run: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "total_records": len(self.records),
            "total_out_of_bounds": self.total_out_of_bounds,
            "per_language": [
                {
                    "language": s.language,
                    "family": s.family,
                    "count": s.n,
                    "mean_delta": s.mean_delta,
                    "std_delta": s.std_delta,
                    "mean_variance": s.mean_variance,
                    "direction_consistency_rate": s.direction_consistency_rate,
                    "out_of_bounds_hits": s.out_of_bounds_hits,
                }
                for s in self.per_language
            ],
            "per_family": self.per_family,
            "per_run": self.per_run,
        }


def _register(analyzer: SentimentIntensityAnalyzer, entries: Iterable[LexiconEntry]) -> None:
    for entry in entries:
        analyzer.lexicon[entry.token.lower()] = entry.valence


def _inject(text: str, token: str, rng: random.Random) -> str:
    words = text.split(" ")
    if not words:
        return token + "."
    index = rng.randrange(len(words) + 1)
    words.insert(index, token)
    return " ".join(words)


def _pick_token(entries: list[LexiconEntry], rng: random.Random) -> LexiconEntry | None:
    if not entries:
        return None
    return rng.choice(entries)


def run_perturbation(
    lex: CulturalLexicon,
    samples: list[BenchmarkSample],
    runs_per_language: int = 5,
    seed: int = 20260925,
) -> PerturbationReport:
    baseline_analyzer = SentimentIntensityAnalyzer()
    tailored_analyzer = SentimentIntensityAnalyzer()
    _register(tailored_analyzer, lex.entries)

    report = PerturbationReport()
    by_language: dict[str, list[PerturbationRecord]] = {}
    by_family: dict[str, list[PerturbationRecord]] = {}

    languages = sorted({sample.language for sample in samples})
    for language in languages:
        lang_samples = [s for s in samples if s.language == language]
        content_in_lang = [
            entry for entry in lex.by_language(language)
            if entry.role == "content" and abs(entry.valence) >= 1.0
        ]
        for run_index in range(runs_per_language):
            rng = random.Random(seed + hash(language) % 10_000 + run_index * 7)
            run_records: list[PerturbationRecord] = []
            for sample in lang_samples:
                token_entry = _pick_token(content_in_lang, rng)
                if token_entry is None:
                    continue
                try:
                    base_compound = baseline_analyzer.polarity_scores(sample.text)["compound"]
                    perturbed_text = _inject(sample.text, token_entry.token, rng)
                    perturbed_compound = tailored_analyzer.polarity_scores(perturbed_text)["compound"]
                except (KeyError, TypeError, ValueError):
                    report.total_out_of_bounds += 1
                    continue
                delta = perturbed_compound - base_compound
                direction_consistent = (
                    (token_entry.valence >= 0 and delta >= -1e-6)
                    or (token_entry.valence < 0 and delta <= 1e-6)
                )
                out_of_bounds = not (
                    -1.0 <= base_compound <= 1.0 and -1.0 <= perturbed_compound <= 1.0
                    and not math.isnan(perturbed_compound)
                )
                if out_of_bounds:
                    report.total_out_of_bounds += 1
                record = PerturbationRecord(
                    sample_id=sample.id,
                    language=language,
                    family=sample.family,
                    feature=sample.feature,
                    injected_token=token_entry.token,
                    injected_valence=token_entry.valence,
                    base_compound=round(base_compound, 6),
                    perturbed_compound=round(perturbed_compound, 6),
                    delta_compound=round(delta, 6),
                    direction_consistent=direction_consistent,
                    out_of_bounds=out_of_bounds,
                )
                run_records.append(record)
                report.records.append(record)
                by_language.setdefault(language, []).append(record)
                by_family.setdefault(sample.family, []).append(record)
            if run_records:
                deltas = [r.delta_compound for r in run_records]
                report.per_run.append({
                    "language": language,
                    "run_index": run_index,
                    "n": len(run_records),
                    "mean_delta": round(statistics.mean(deltas), 6),
                    "variance_delta": round(statistics.pvariance(deltas), 6) if len(deltas) > 1 else 0.0,
                    "direction_consistent": sum(1 for r in run_records if r.direction_consistent),
                })

    for language, records in sorted(by_language.items()):
        deltas = [r.delta_compound for r in records]
        variance_per_run = [
            run["variance_delta"] for run in report.per_run
            if run["language"] == language
        ]
        report.per_language.append(LanguageStat(
            language=language,
            family=records[0].family if records else "",
            n=len(records),
            mean_delta=round(statistics.mean(deltas), 6) if deltas else 0.0,
            std_delta=round(statistics.stdev(deltas), 6) if len(deltas) > 1 else 0.0,
            mean_variance=round(statistics.mean(variance_per_run), 6) if variance_per_run else 0.0,
            direction_consistency_rate=round(
                sum(1 for r in records if r.direction_consistent) / len(records), 6
            ) if records else 0.0,
            out_of_bounds_hits=sum(1 for r in records if r.out_of_bounds),
        ))

    for family, records in sorted(by_family.items()):
        deltas = [r.delta_compound for r in records]
        report.per_family[family] = {
            "count": len(records),
            "mean_delta": round(statistics.mean(deltas), 6) if deltas else 0.0,
            "std_delta": round(statistics.stdev(deltas), 6) if len(deltas) > 1 else 0.0,
            "direction_consistency_rate": round(
                sum(1 for r in records if r.direction_consistent) / len(records), 6
            ) if records else 0.0,
            "out_of_bounds_hits": sum(1 for r in records if r.out_of_bounds),
        }

    return report
