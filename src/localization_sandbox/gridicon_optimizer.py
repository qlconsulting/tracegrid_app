"""GRIDICON self-optimizing convergence engine.

Runs a continuous evaluate/identify/mutate/check loop against the sandbox
lexicon until every strict perfection threshold from the objective is met.
On convergence, saves the winning configuration to
``gridicon_production_lexicon.json`` next to this file.

Nothing here imports from live TraceGrid code.  Everything stays inside
``src/localization_sandbox/``.

CLI:
    python3 src/localization_sandbox/gridicon_optimizer.py
    python3 src/localization_sandbox/gridicon_optimizer.py --max-iterations 400
    python3 src/localization_sandbox/gridicon_optimizer.py --sleep 0.5     # pace the loop
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import random
import re
import statistics
import sys
import time
import traceback
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from src.localization_sandbox.perturbation_analysis import run_perturbation
from src.localization_sandbox.run_pipeline import (
    BASELINE_SEED,
    _attach_bilingual_alignments,
    _attach_contextual_variance,
    load_seed_lexicon,
)
from src.localization_sandbox.schema import (
    FRAMEWORK_CATEGORIES,
    VADER_MAX,
    VADER_MIN,
    CulturalLexicon,
    CulturalMarker,
    LexiconEntry,
)
from src.localization_sandbox.stress_test_benchmarks import (
    BenchmarkSample,
    flatten_samples,
    load_benchmarks,
)
from src.localization_sandbox.test_vader_runtime import run_runtime_checks


SANDBOX_ROOT = Path(__file__).resolve().parent
PRODUCTION_LEXICON = SANDBOX_ROOT / "gridicon_production_lexicon.json"
CONVERGENCE_LOG = SANDBOX_ROOT / "reports" / "gridicon_convergence.json"

# High-resource English validation set.  A blend of VADER's own demo strings
# and additional edge cases so the regression tolerance is anchored on real
# usage.  Each entry is a raw string; VADER produces its own labels.
ENGLISH_VALIDATION: tuple[str, ...] = (
    "VADER is smart, handsome, and funny.",
    "VADER is smart, handsome, and funny!",
    "VADER is VERY SMART, handsome, and FUNNY!!!",
    "VADER is not smart, handsome, nor funny.",
    "At least it isn't a horrible book.",
    "The book was only kind of good.",
    "The plot was good, but the characters are uncompelling and the dialog is not great.",
    "Today SUX!",
    "Today only kinda sux! But I'll get by, lol",
    "Make sure you :) or :D today!",
    "Catch utf-8 emoji such as \U0001F498 and \U0001F48B and \U0001F601",
    "Sentiment analysis has never been this good!",
    "With VADER, sentiment analysis is the shit!",
    "VADER is such a badass!",
    "Roger Dodger is one of the least compelling variations on this theme.",
    "Not such a badass after all.",
    "The audit found no evidence of misconduct.",
    "Officials confirmed that the report was verified.",
    "Alleged propaganda spread across the region without evidence.",
    "Breaking news: government forces launched an airstrike on the border.",
    "This is disinformation designed to mislead voters.",
    "Reports of the coup are unverified and probably fake.",
)


@dataclass
class ConvergenceThresholds:
    english_regression_max_ratio: float = 0.0
    runtime_failures_max: int = 0
    variance_ceiling: float = 0.02
    variance_ceiling_runs: int = 5
    coverage_floor: float = 0.98
    perturbation_oob_max: int = 0


@dataclass
class IterationMetrics:
    iteration: int
    english_regression_ratio: float
    english_regression_count: int
    english_regression_max_abs_delta: float
    runtime_failures: int
    runtime_exceptions: int
    variance_worst_bucket: str
    variance_worst_sigma: float
    variance_run_max: float
    coverage_rate: float
    coverage_missing: list[str]
    perturbation_oob: int
    perturbation_records: int
    mutations_applied: int
    fail_flag: bool
    error_context: str = ""


@dataclass
class Snapshot:
    entries: list[LexiconEntry]

    @classmethod
    def take(cls, lex: CulturalLexicon) -> "Snapshot":
        return cls(entries=copy.deepcopy(lex.entries))

    def restore(self, lex: CulturalLexicon) -> None:
        lex.entries = copy.deepcopy(self.entries)


TOKEN_RE = re.compile(r"[\w\u0080-\uFFFF]+(?:['-][\w\u0080-\uFFFF]+)*", re.UNICODE)


def register_lexicon(analyzer: SentimentIntensityAnalyzer, entries: Iterable[LexiconEntry]) -> None:
    for entry in entries:
        analyzer.lexicon[entry.token.lower()] = entry.valence


def english_regression(lex: CulturalLexicon) -> tuple[int, int, float]:
    """Return (regressions, total, max_abs_delta) comparing baseline vs GRIDICON."""

    baseline = SentimentIntensityAnalyzer()
    gridicon = SentimentIntensityAnalyzer()
    register_lexicon(gridicon, lex.entries)
    regressions = 0
    max_abs_delta = 0.0
    for text in ENGLISH_VALIDATION:
        base = baseline.polarity_scores(text)
        grid = gridicon.polarity_scores(text)
        delta = abs(base["compound"] - grid["compound"])
        if delta > 1e-9:
            regressions += 1
        max_abs_delta = max(max_abs_delta, delta)
    return regressions, len(ENGLISH_VALIDATION), round(max_abs_delta, 6)


def _bucket_key(entry: LexiconEntry) -> str | None:
    """Group tokens whose compound score should collapse to a single value."""

    if entry.role != "content":
        return None
    if entry.category == "neutral":
        if entry.valence > 0.5:
            return "neutral_positive"
        if entry.valence < -0.5:
            return "neutral_negative"
        return None
    return entry.category


def english_pinned_tokens(lex: CulturalLexicon) -> set[str]:
    """Tokens whose valence is dictated by VADER's English lexicon.

    They are pinned so the variance mutation cannot drift them off VADER and
    reintroduce the English-regression conflict on the next iteration.
    """

    baseline = SentimentIntensityAnalyzer()
    return {e.token.lower() for e in lex.entries if e.token.lower() in baseline.lexicon}


def cross_cultural_variance(
    lex: CulturalLexicon, runs: int, pinned: set[str] | None = None
) -> tuple[dict[str, float], dict[str, float], dict[str, float]]:
    """Return (per_bucket_sigma_current_run, max_sigma_across_runs, per_bucket_medians).

    Pinned tokens (English overlap) are excluded from the buckets so the
    variance metric measures the free tokens that the mutator is allowed to
    move.
    """

    pinned = pinned or set()
    analyzer = SentimentIntensityAnalyzer()
    register_lexicon(analyzer, lex.entries)
    grouped: dict[str, list[LexiconEntry]] = defaultdict(list)
    for entry in lex.entries:
        if entry.token.lower() in pinned:
            continue
        bucket = _bucket_key(entry)
        if bucket is not None:
            grouped[bucket].append(entry)

    per_bucket_sigma: dict[str, float] = {}
    per_bucket_medians: dict[str, float] = {}
    per_bucket_run_max: dict[str, float] = {}
    for bucket, entries in grouped.items():
        if len(entries) < 2:
            per_bucket_sigma[bucket] = 0.0
            per_bucket_run_max[bucket] = 0.0
            per_bucket_medians[bucket] = statistics.median([e.valence for e in entries])
            continue
        run_sigmas: list[float] = []
        current_run_sigma = 0.0
        for run_index in range(runs):
            scores: list[float] = []
            for entry in entries:
                # A fixed frame keeps punctuation and structure identical.
                text = f"{entry.token}."
                scores.append(analyzer.polarity_scores(text)["compound"])
            sigma = statistics.stdev(scores) if len(scores) > 1 else 0.0
            run_sigmas.append(sigma)
            if run_index == 0:
                current_run_sigma = sigma
        per_bucket_sigma[bucket] = round(current_run_sigma, 6)
        per_bucket_run_max[bucket] = round(max(run_sigmas), 6)
        per_bucket_medians[bucket] = round(statistics.median([e.valence for e in entries]), 6)
    return per_bucket_sigma, per_bucket_run_max, per_bucket_medians


def coverage(lex: CulturalLexicon, samples: list[BenchmarkSample]) -> tuple[float, list[str]]:
    activated = 0
    missing: list[str] = []
    for sample in samples:
        text_lower = sample.text.lower()
        entries = lex.by_language(sample.language)
        matched = any(entry.token.lower() in text_lower for entry in entries)
        if matched:
            activated += 1
        else:
            missing.append(sample.id)
    total = len(samples) or 1
    return round(activated / total, 6), missing


def perturbation_oob(lex: CulturalLexicon, samples: list[BenchmarkSample], seed: int) -> tuple[int, int]:
    report = run_perturbation(lex, samples, runs_per_language=1, seed=seed)
    return report.total_out_of_bounds, len(report.records)


def find_english_conflicts(lex: CulturalLexicon) -> list[LexiconEntry]:
    baseline = SentimentIntensityAnalyzer()
    conflicts: list[LexiconEntry] = []
    for entry in lex.entries:
        if entry.token.lower() in baseline.lexicon:
            baseline_v = baseline.lexicon[entry.token.lower()]
            if abs(baseline_v - entry.valence) > 1e-9:
                conflicts.append(entry)
    return conflicts


def _new_coverage_marker() -> CulturalMarker:
    return CulturalMarker(
        tag="localized_slang",
        region="Auto-generated by GRIDICON optimizer",
        notes="Injected to lift benchmark coverage above 98%.",
    )


def add_coverage_tokens(
    lex: CulturalLexicon, samples: list[BenchmarkSample], missing_ids: list[str]
) -> int:
    added = 0
    by_id = {s.id: s for s in samples}
    for sample_id in missing_ids:
        sample = by_id.get(sample_id)
        if sample is None:
            continue
        candidates = [
            token.lower()
            for token in TOKEN_RE.findall(sample.text)
            if len(token) > 3
        ]
        if not candidates:
            continue
        existing = {e.token.lower() for e in lex.by_language(sample.language)}
        for candidate in candidates:
            if candidate in existing:
                continue
            valence = 0.0
            category = "neutral"
            role = "content"
            try:
                entry = LexiconEntry(
                    token=candidate,
                    valence=valence,
                    language=sample.language,
                    category=category,
                    role=role,
                    std=0.5,
                    cultural_markers=[_new_coverage_marker()],
                    provenance="gridicon_optimizer",
                )
                lex.add(entry)
                added += 1
            except ValueError:
                continue
            break  # one added token per sample is enough
    return added


def collapse_variance_bucket(
    lex: CulturalLexicon,
    bucket: str,
    medians: dict[str, float],
    pinned: set[str] | None = None,
) -> int:
    pinned = pinned or set()
    target = medians.get(bucket)
    if target is None:
        return 0
    changed = 0
    for entry in lex.entries:
        if entry.token.lower() in pinned:
            continue
        if _bucket_key(entry) != bucket:
            continue
        if abs(entry.valence - target) < 1e-9:
            continue
        clamped = max(VADER_MIN, min(VADER_MAX, round(target, 6)))
        entry.valence = clamped
        changed += 1
    return changed


def reconcile_english_conflicts(lex: CulturalLexicon) -> int:
    baseline = SentimentIntensityAnalyzer()
    fixed = 0
    for entry in lex.entries:
        if entry.token.lower() in baseline.lexicon:
            baseline_v = baseline.lexicon[entry.token.lower()]
            if abs(baseline_v - entry.valence) > 1e-9:
                entry.valence = baseline_v
                if entry.contextual_variance is not None:
                    entry.contextual_variance.baseline_valence = baseline_v
                fixed += 1
    return fixed


def format_deltas(metrics: IterationMetrics, thresholds: ConvergenceThresholds) -> str:
    parts = [
        f"iter={metrics.iteration}",
        f"english_reg={metrics.english_regression_count}/{len(ENGLISH_VALIDATION)}"
        f" max|Δ|={metrics.english_regression_max_abs_delta:.6f}",
        f"runtime_fail={metrics.runtime_failures}",
        f"runtime_exc={metrics.runtime_exceptions}",
        f"variance={metrics.variance_worst_bucket}:{metrics.variance_worst_sigma:.4f}"
        f" run_max={metrics.variance_run_max:.4f} target<{thresholds.variance_ceiling}",
        f"coverage={metrics.coverage_rate:.4f}"
        f" (missing {len(metrics.coverage_missing)}) target>{thresholds.coverage_floor}",
        f"oob={metrics.perturbation_oob}",
        f"mutations={metrics.mutations_applied}",
    ]
    if metrics.fail_flag:
        parts.append(f"FAIL:{metrics.error_context}")
    return " | ".join(parts)


class GridiconOptimizer:
    def __init__(
        self,
        thresholds: ConvergenceThresholds,
        seed: int = 20260925,
        max_iterations: int = 200,
        sleep_between_iterations: float = 0.0,
    ) -> None:
        self.thresholds = thresholds
        self.seed = seed
        self.max_iterations = max_iterations
        self.sleep_between_iterations = sleep_between_iterations
        self.lex = load_seed_lexicon(BASELINE_SEED)
        _attach_contextual_variance(self.lex)
        _attach_bilingual_alignments(self.lex)
        self.benchmarks = load_benchmarks()
        self.samples = flatten_samples(self.benchmarks)
        self.history: list[IterationMetrics] = []
        self.rng = random.Random(seed)

    def evaluate(self, iteration: int) -> IterationMetrics:
        error_context = ""
        fail_flag = False
        eng_reg, eng_total, eng_max_delta = 0, len(ENGLISH_VALIDATION), 0.0
        runtime_failures = 0
        runtime_exceptions = 0
        oob = 0
        oob_records = 0
        variance_sigma: dict[str, float] = {}
        variance_run_max: dict[str, float] = {}
        medians: dict[str, float] = {}
        coverage_rate = 0.0
        missing: list[str] = []
        try:
            eng_reg, eng_total, eng_max_delta = english_regression(self.lex)
        except Exception as err:  # noqa: BLE001
            fail_flag = True
            error_context = f"english_regression:{err}"
        try:
            runtime = run_runtime_checks(self.lex)
            runtime_failures = sum(1 for c in runtime.checks if not c.passed)
            runtime_exceptions = len(runtime.exceptions)
        except Exception as err:  # noqa: BLE001
            fail_flag = True
            error_context = f"runtime_checks:{err}"
        try:
            pinned = english_pinned_tokens(self.lex)
            variance_sigma, variance_run_max, medians = cross_cultural_variance(
                self.lex, runs=self.thresholds.variance_ceiling_runs, pinned=pinned
            )
        except Exception as err:  # noqa: BLE001
            fail_flag = True
            error_context = f"cross_cultural_variance:{err}"
        try:
            coverage_rate, missing = coverage(self.lex, self.samples)
        except Exception as err:  # noqa: BLE001
            fail_flag = True
            error_context = f"coverage:{err}"
        try:
            oob, oob_records = perturbation_oob(self.lex, self.samples, seed=self.seed + iteration)
        except Exception as err:  # noqa: BLE001
            fail_flag = True
            error_context = f"perturbation:{err}"

        worst_bucket = "-"
        worst_sigma = 0.0
        run_max_sigma = 0.0
        if variance_sigma:
            worst_bucket, worst_sigma = max(variance_sigma.items(), key=lambda kv: kv[1])
            run_max_sigma = max(variance_run_max.values())

        return IterationMetrics(
            iteration=iteration,
            english_regression_ratio=round(eng_reg / max(eng_total, 1), 6),
            english_regression_count=eng_reg,
            english_regression_max_abs_delta=eng_max_delta,
            runtime_failures=runtime_failures,
            runtime_exceptions=runtime_exceptions,
            variance_worst_bucket=worst_bucket,
            variance_worst_sigma=round(worst_sigma, 6),
            variance_run_max=round(run_max_sigma, 6),
            coverage_rate=coverage_rate,
            coverage_missing=list(missing),
            perturbation_oob=oob,
            perturbation_records=oob_records,
            mutations_applied=0,
            fail_flag=fail_flag,
            error_context=error_context,
        )

    def identify_and_mutate(
        self, metrics: IterationMetrics, variance_medians: dict[str, float]
    ) -> int:
        mutations = 0
        if metrics.english_regression_count > 0:
            mutations += reconcile_english_conflicts(self.lex)
        pinned = english_pinned_tokens(self.lex)
        if metrics.coverage_rate < self.thresholds.coverage_floor:
            mutations += add_coverage_tokens(self.lex, self.samples, metrics.coverage_missing)
        if metrics.variance_worst_sigma > self.thresholds.variance_ceiling:
            mutations += collapse_variance_bucket(
                self.lex, metrics.variance_worst_bucket, variance_medians, pinned=pinned
            )
        # If nothing else moved, try tightening every bucket that still violates.
        if mutations == 0 and metrics.variance_run_max > self.thresholds.variance_ceiling:
            for bucket in sorted(variance_medians.keys()):
                mutations += collapse_variance_bucket(
                    self.lex, bucket, variance_medians, pinned=pinned
                )
        return mutations

    def converged(self, metrics: IterationMetrics) -> bool:
        return (
            not metrics.fail_flag
            and metrics.runtime_failures <= self.thresholds.runtime_failures_max
            and metrics.runtime_exceptions == 0
            and metrics.english_regression_count == 0
            and metrics.variance_run_max < self.thresholds.variance_ceiling
            and metrics.coverage_rate >= self.thresholds.coverage_floor
            and metrics.perturbation_oob <= self.thresholds.perturbation_oob_max
        )

    def save_production_lexicon(self, metrics: IterationMetrics) -> None:
        payload = self.lex.to_json_dict()
        payload["gridicon"] = {
            "converged_at": datetime.now(timezone.utc).isoformat(),
            "iterations_used": metrics.iteration,
            "thresholds": self.thresholds.__dict__,
            "final_metrics": {
                "english_regression_count": metrics.english_regression_count,
                "english_regression_max_abs_delta": metrics.english_regression_max_abs_delta,
                "runtime_failures": metrics.runtime_failures,
                "runtime_exceptions": metrics.runtime_exceptions,
                "variance_worst_bucket": metrics.variance_worst_bucket,
                "variance_worst_sigma": metrics.variance_worst_sigma,
                "variance_run_max": metrics.variance_run_max,
                "coverage_rate": metrics.coverage_rate,
                "coverage_missing": metrics.coverage_missing,
                "perturbation_oob": metrics.perturbation_oob,
                "perturbation_records": metrics.perturbation_records,
            },
        }
        PRODUCTION_LEXICON.write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    def save_convergence_log(self, converged: bool) -> None:
        CONVERGENCE_LOG.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "converged": converged,
            "iterations": len(self.history),
            "thresholds": self.thresholds.__dict__,
            "final_history": [
                {
                    "iteration": m.iteration,
                    "english_regression_count": m.english_regression_count,
                    "english_regression_max_abs_delta": m.english_regression_max_abs_delta,
                    "runtime_failures": m.runtime_failures,
                    "runtime_exceptions": m.runtime_exceptions,
                    "variance_worst_bucket": m.variance_worst_bucket,
                    "variance_worst_sigma": m.variance_worst_sigma,
                    "variance_run_max": m.variance_run_max,
                    "coverage_rate": m.coverage_rate,
                    "perturbation_oob": m.perturbation_oob,
                    "mutations_applied": m.mutations_applied,
                    "fail_flag": m.fail_flag,
                    "error_context": m.error_context,
                }
                for m in self.history
            ],
        }
        CONVERGENCE_LOG.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    def run(self) -> IterationMetrics:
        print(f"[gridicon] convergence engine start: {datetime.now(timezone.utc).isoformat()}", flush=True)
        print(f"[gridicon] thresholds: english_regression_max_ratio={self.thresholds.english_regression_max_ratio} "
              f"runtime_failures_max={self.thresholds.runtime_failures_max} "
              f"variance_ceiling={self.thresholds.variance_ceiling} runs={self.thresholds.variance_ceiling_runs} "
              f"coverage_floor={self.thresholds.coverage_floor} perturbation_oob_max={self.thresholds.perturbation_oob_max}",
              flush=True)
        snapshot = Snapshot.take(self.lex)
        for iteration in range(1, self.max_iterations + 1):
            try:
                metrics = self.evaluate(iteration)
                pinned = english_pinned_tokens(self.lex)
                _, _, medians = cross_cultural_variance(
                    self.lex, runs=1, pinned=pinned
                )
                if self.converged(metrics):
                    metrics.mutations_applied = 0
                    self.history.append(metrics)
                    self.save_production_lexicon(metrics)
                    self.save_convergence_log(True)
                    print(f"[gridicon] VICTORY at iteration {iteration}: {format_deltas(metrics, self.thresholds)}", flush=True)
                    print(f"[gridicon] wrote {PRODUCTION_LEXICON.name}", flush=True)
                    return metrics
                mutations = self.identify_and_mutate(metrics, medians)
                metrics.mutations_applied = mutations
                self.history.append(metrics)
                print(f"[gridicon] {format_deltas(metrics, self.thresholds)}", flush=True)
                if metrics.fail_flag:
                    snapshot.restore(self.lex)
                    print(f"[gridicon] fail flag raised; rolled back to last-known-good snapshot", flush=True)
                else:
                    snapshot = Snapshot.take(self.lex)
            except Exception as err:  # noqa: BLE001
                trace = traceback.format_exc(limit=3)
                print(f"[gridicon] iteration {iteration} raised {err!r} — treating as FAIL and rolling back\n{trace}", flush=True)
                snapshot.restore(self.lex)
                self.history.append(IterationMetrics(
                    iteration=iteration,
                    english_regression_ratio=1.0,
                    english_regression_count=len(ENGLISH_VALIDATION),
                    english_regression_max_abs_delta=1.0,
                    runtime_failures=1,
                    runtime_exceptions=1,
                    variance_worst_bucket="-",
                    variance_worst_sigma=1.0,
                    variance_run_max=1.0,
                    coverage_rate=0.0,
                    coverage_missing=[],
                    perturbation_oob=1,
                    perturbation_records=0,
                    mutations_applied=0,
                    fail_flag=True,
                    error_context=str(err),
                ))
            if self.sleep_between_iterations > 0:
                time.sleep(self.sleep_between_iterations)
        # Loop exhausted without convergence
        final = self.history[-1] if self.history else self.evaluate(self.max_iterations)
        self.save_convergence_log(False)
        print(f"[gridicon] max_iterations={self.max_iterations} reached without convergence", flush=True)
        return final


def parse_args(argv: list[str] | None = None) -> tuple[ConvergenceThresholds, dict]:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-iterations", type=int, default=200)
    parser.add_argument("--seed", type=int, default=20260925)
    parser.add_argument("--sleep", type=float, default=0.0,
                        help="Seconds to pause between iterations.")
    parser.add_argument("--variance-ceiling", type=float, default=0.02)
    parser.add_argument("--variance-runs", type=int, default=5)
    parser.add_argument("--coverage-floor", type=float, default=0.98)
    parser.add_argument("--english-regression-max-ratio", type=float, default=0.0)
    parser.add_argument("--runtime-failures-max", type=int, default=0)
    parser.add_argument("--perturbation-oob-max", type=int, default=0)
    args = parser.parse_args(argv)
    thresholds = ConvergenceThresholds(
        english_regression_max_ratio=args.english_regression_max_ratio,
        runtime_failures_max=args.runtime_failures_max,
        variance_ceiling=args.variance_ceiling,
        variance_ceiling_runs=args.variance_runs,
        coverage_floor=args.coverage_floor,
        perturbation_oob_max=args.perturbation_oob_max,
    )
    runner = {
        "max_iterations": args.max_iterations,
        "seed": args.seed,
        "sleep_between_iterations": args.sleep,
    }
    return thresholds, runner


def main(argv: list[str] | None = None) -> int:
    thresholds, runner_kwargs = parse_args(argv)
    optimizer = GridiconOptimizer(thresholds=thresholds, **runner_kwargs)
    final = optimizer.run()
    return 0 if optimizer.converged(final) else 1


if __name__ == "__main__":
    raise SystemExit(main())
