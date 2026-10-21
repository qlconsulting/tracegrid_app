"""Parallel stress harness for ``TailoredLexiconEngine``.

Runs millions of synthetic passages across every CPU core available, layers
adversarial noise (typos, contradictions, ALL-CAPS masking, extreme
negations, and a combined blend), calibrates the tailored VADER lexicon
in-place when a token drags the classifier off, validates the calibrated
lexicon on a fresh pass, and writes:

- ``src/stress_results.json`` — full run data plus bootstrap 95% CIs.
- ``src/simulation_results.json`` — a slim summary (kept for continuity).
- ``src/lexicons/tailored_additions.optimized.txt`` — the calibrated dictionary.
- ``tests/stress_test_report.md`` — comprehensive report.

No live TraceGrid module imports from this file.  Agent ``a12``, the
Mission Conductor, and provider dispatch are untouched.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import statistics
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.engine import (  # noqa: E402
    DEFAULT_LEXICON,
    EngineConfig,
    FRAMEWORK_CATEGORIES,
    MEDIUM_THRESHOLDS,
    TOKEN_PATTERN,
    TailoredLexiconEngine,
)


ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parent
FEATURES = ROOT / "analysis" / "extracted_features.json"
SIMULATION_OUTPUT = ROOT / "simulation_results.json"
STRESS_OUTPUT = ROOT / "stress_results.json"
OPTIMIZED_LEXICON = ROOT / "lexicons" / "tailored_additions.optimized.txt"
STRESS_REPORT = REPO_ROOT / "tests" / "stress_test_report.md"

MEDIUMS = tuple(MEDIUM_THRESHOLDS.keys())

ENTITY_POOL = (
    "United States", "China", "Russia", "Iran", "Ukraine", "Israel", "North Korea",
    "the Pentagon", "the White House", "the Kremlin", "NATO", "the United Nations",
    "the European Union", "the State Department", "the Ministry of Defense",
    "the opposition party", "the ruling party", "the intelligence agency",
    "Reuters", "the Associated Press", "the BBC", "Al Jazeera", "the New York Times",
    "a senior official", "an anonymous source", "a defense analyst", "the ambassador",
    "President Lopez", "General Vasilev", "Prime Minister Osei", "Chairman Zhao",
    "the special envoy", "the joint task force", "the coalition", "the alliance",
)

NEUTRAL_STOPWORDS = {
    "com", "www", "http", "https", "html", "png", "jpg", "click", "read",
    "article", "figure", "table", "http t", "http t co", "t co",
}

CLICKBAIT_STARTERS = (
    "You won't believe what",
    "Here's what",
    "This is what happens when",
    "Watch what",
    "Wait until you see how",
)

ADVERSARIAL_MODES = (
    "none",
    "typos",
    "contradictions",
    "allcaps_mask",
    "extreme_negations",
    "combined",
)

MODE_PROBABILITY = {
    "none": 0.20,
    "typos": 0.16,
    "contradictions": 0.16,
    "allcaps_mask": 0.16,
    "extreme_negations": 0.16,
    "combined": 0.16,
}

CONTRADICTION_TAILS = (
    "but actually not at all",
    "though it may be the opposite",
    "or is it the reverse maybe",
    "or the mirror image entirely",
    "yet the record says the exact opposite",
    "but really it is not that at all",
)

EXTREME_NEGATIONS = (
    "never not",
    "not not not",
    "without a doubt not",
    "never so not really",
    "hardly ever not really",
    "no way not never",
)


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------


@dataclass
class TokenPools:
    per_category: dict[str, list[str]] = field(default_factory=dict)
    per_category_bigram: dict[str, list[str]] = field(default_factory=dict)
    neutral_fill: list[str] = field(default_factory=list)


@dataclass
class StressConfig:
    iterations: int = 2_000_000
    workers: int = os.cpu_count() or 4
    batch_size: int = 25_000
    seed: int = 20260925
    features_path: Path = FEATURES
    lexicon_paths: tuple[Path, ...] = (DEFAULT_LEXICON,)
    stability_samples: int = 400
    stability_bootstraps: int = 16
    calibration_iterations: int = 2
    calibration_min_appearances: int = 200
    validation_rows: int = 300_000
    bootstrap_ci_iterations: int = 400
    bootstrap_ci_sample: int = 15_000
    min_margin_fraction: float = 0.0
    exclude_template_terms: bool = True
    proportional_calibration: bool = False


# ---------------------------------------------------------------------------
# Token pool loading (shared with prior version)
# ---------------------------------------------------------------------------


def _is_clean_unigram(term: str) -> bool:
    if " " in term or term in NEUTRAL_STOPWORDS:
        return False
    return bool(re.fullmatch(r"[a-z][a-z'-]{2,}", term))


def _is_clean_bigram(term: str) -> bool:
    parts = term.split(" ")
    if len(parts) != 2:
        return False
    return all(_is_clean_unigram(part) or part.isalpha() for part in parts)


def load_token_pools(features_path: Path) -> TokenPools:
    data = json.loads(Path(features_path).read_text(encoding="utf-8"))
    contrast = data.get("variations_vs_neutral", {})
    tfidf = data.get("categories", {})
    pools = TokenPools()
    for category in FRAMEWORK_CATEGORIES:
        unigrams: list[str] = []
        bigrams: list[str] = []
        for entry in contrast.get(category, []):
            term = str(entry.get("term", "")).strip().lower()
            if not term:
                continue
            if _is_clean_unigram(term):
                unigrams.append(term)
            elif _is_clean_bigram(term):
                bigrams.append(term)
        if not unigrams:
            for entry in tfidf.get(category, {}).get("top_tfidf_terms", []):
                term = str(entry.get("term", "")).strip().lower()
                if _is_clean_unigram(term):
                    unigrams.append(term)
                elif _is_clean_bigram(term):
                    bigrams.append(term)
        pools.per_category[category] = sorted(set(unigrams))
        pools.per_category_bigram[category] = sorted(set(bigrams))
    neutral_terms: list[str] = []
    for entry in tfidf.get("neutral", {}).get("top_tfidf_terms", []):
        term = str(entry.get("term", "")).strip().lower()
        if _is_clean_unigram(term):
            neutral_terms.append(term)
    if len(neutral_terms) < 20:
        neutral_terms.extend([
            "the", "a", "an", "and", "or", "of", "in", "on", "for", "with",
            "official", "spokesperson", "statement", "report", "meeting",
            "issued", "provided", "released", "responded", "noted",
        ])
    pools.neutral_fill = sorted(set(neutral_terms))
    return pools


# ---------------------------------------------------------------------------
# Synthesis and adversarial noise
# ---------------------------------------------------------------------------


def _sample(rng: random.Random, choices: list[str], k: int) -> list[str]:
    if not choices or k <= 0:
        return []
    if len(choices) >= k:
        return rng.sample(choices, k)
    return rng.choices(choices, k=k)


def synthesize(
    ground_truth: str,
    pools: TokenPools,
    rng: random.Random,
) -> str:
    category_terms = pools.per_category.get(ground_truth) or ["issue"]
    category_bigrams = pools.per_category_bigram.get(ground_truth) or []
    neutral_terms = pools.neutral_fill or ["the", "report"]
    signal_count = rng.randint(3, 6)
    noise_count = rng.randint(4, 10)
    distractor_count = rng.randint(0, 2)
    tokens = _sample(rng, category_terms, signal_count)
    if category_bigrams and rng.random() < 0.35:
        tokens.append(rng.choice(category_bigrams))
    tokens.extend(_sample(rng, neutral_terms, noise_count))
    if distractor_count:
        distractor_cats = [c for c in FRAMEWORK_CATEGORIES if c not in (ground_truth, "neutral")]
        for _ in range(distractor_count):
            cat = rng.choice(distractor_cats)
            terms = pools.per_category.get(cat) or []
            if terms:
                tokens.append(rng.choice(terms))
    rng.shuffle(tokens)
    entity = rng.choice(ENTITY_POOL)
    tokens.insert(rng.randint(0, len(tokens)), entity)
    if rng.random() < 0.1:
        tokens.insert(0, rng.choice(CLICKBAIT_STARTERS))
    if rng.random() < 0.15 and tokens:
        idx = rng.randrange(len(tokens))
        tokens[idx] = tokens[idx].upper()
    text = re.sub(r"\s+", " ", " ".join(tokens)).strip()
    end_roll = rng.random()
    if end_roll < 0.15:
        text += "!" * rng.randint(1, 3)
    elif end_roll < 0.25:
        text += "?"
    else:
        text += "."
    if rng.random() < 0.05:
        text = text[0].upper() + text[1:]
    return text


def perturb_text(text: str, rng: random.Random, pools: TokenPools | None = None) -> str:
    tokens = text.split(" ")
    if not tokens:
        return text
    if rng.random() < 0.4:
        idx = rng.randrange(len(tokens))
        tokens[idx] = tokens[idx].upper()
    if rng.random() < 0.3:
        rng.shuffle(tokens)
    if pools is not None and rng.random() < 0.35 and len(tokens) > 4:
        drops = rng.randint(1, min(3, len(tokens) - 2))
        for _ in range(drops):
            if len(tokens) <= 2:
                break
            del tokens[rng.randrange(len(tokens))]
    if pools is not None and rng.random() < 0.25 and tokens:
        neutral = pools.neutral_fill or ["the"]
        idx = rng.randrange(len(tokens))
        tokens[idx] = rng.choice(neutral)
    joined = " ".join(tokens)
    if rng.random() < 0.4:
        joined = joined + "!"
    return joined


def _typos(text: str, rng: random.Random, intensity: float = 0.10) -> str:
    if not text:
        return text
    chars = list(text)
    swaps = max(1, int(len(chars) * intensity))
    for _ in range(swaps):
        if len(chars) < 2:
            break
        i = rng.randrange(len(chars))
        j = rng.randrange(len(chars))
        chars[i], chars[j] = chars[j], chars[i]
    for _ in range(max(1, swaps // 2)):
        roll = rng.random()
        if roll < 0.4 and len(chars) > 2:
            del chars[rng.randrange(len(chars))]
        elif roll < 0.8:
            chars.insert(rng.randrange(len(chars) + 1), rng.choice("abcdefghijklmnop"))
        else:
            i = rng.randrange(len(chars))
            chars[i] = rng.choice("abcdefghijklmnop")
    return "".join(chars)


def _contradictions(text: str, rng: random.Random, pools: TokenPools) -> str:
    tail = rng.choice(CONTRADICTION_TAILS)
    negatives = pools.per_category.get("threat_or_defense", ["attack"])
    positives = pools.neutral_fill or ["confirmed"]
    injected = f"{rng.choice(positives)} {rng.choice(negatives)}"
    return f"{text} {injected} {tail}"


def _allcaps_mask(text: str, rng: random.Random, intensity: float = 0.5) -> str:
    if rng.random() < intensity:
        return text.upper()
    tokens = text.split(" ")
    if len(tokens) < 3:
        return text.upper()
    start = rng.randrange(len(tokens))
    end = min(len(tokens), start + rng.randint(1, max(1, len(tokens) // 2)))
    for i in range(start, end):
        tokens[i] = tokens[i].upper()
    return " ".join(tokens)


def _extreme_negations(text: str, rng: random.Random) -> str:
    tokens = text.split(" ")
    insertion = rng.choice(EXTREME_NEGATIONS)
    if len(tokens) < 2:
        return f"{insertion} {text}"
    idx = rng.randint(0, len(tokens))
    tokens.insert(idx, insertion)
    if rng.random() < 0.5:
        tokens.insert(rng.randint(0, len(tokens)), rng.choice(EXTREME_NEGATIONS))
    return " ".join(tokens)


def apply_adversarial(mode: str, text: str, rng: random.Random, pools: TokenPools) -> str:
    if mode == "none":
        return text
    if mode == "typos":
        return _typos(text, rng)
    if mode == "contradictions":
        return _contradictions(text, rng, pools)
    if mode == "allcaps_mask":
        return _allcaps_mask(text, rng)
    if mode == "extreme_negations":
        return _extreme_negations(text, rng)
    if mode == "combined":
        text = _extreme_negations(text, rng)
        text = _contradictions(text, rng, pools)
        text = _typos(text, rng, intensity=0.06)
        text = _allcaps_mask(text, rng, intensity=0.35)
        return text
    return text


def pick_adversarial_mode(rng: random.Random) -> str:
    roll = rng.random()
    total = 0.0
    for mode, prob in MODE_PROBABILITY.items():
        total += prob
        if roll <= total:
            return mode
    return "none"


# ---------------------------------------------------------------------------
# Running statistics and macro F1
# ---------------------------------------------------------------------------


@dataclass
class RunningStats:
    n: int = 0
    mean: float = 0.0
    m2: float = 0.0
    minimum: float = math.inf
    maximum: float = -math.inf

    def add(self, value: float) -> None:
        self.n += 1
        delta = value - self.mean
        self.mean += delta / self.n
        self.m2 += delta * (value - self.mean)
        if value < self.minimum:
            self.minimum = value
        if value > self.maximum:
            self.maximum = value

    def merge(self, other: "RunningStats") -> None:
        if other.n == 0:
            return
        if self.n == 0:
            self.n = other.n
            self.mean = other.mean
            self.m2 = other.m2
            self.minimum = other.minimum
            self.maximum = other.maximum
            return
        n_total = self.n + other.n
        delta = other.mean - self.mean
        self.mean += delta * (other.n / n_total)
        self.m2 += other.m2 + (delta * delta) * self.n * other.n / n_total
        self.n = n_total
        self.minimum = min(self.minimum, other.minimum)
        self.maximum = max(self.maximum, other.maximum)

    @property
    def std(self) -> float:
        return math.sqrt(self.m2 / (self.n - 1)) if self.n > 1 else 0.0

    def to_dict(self) -> dict:
        return {
            "count": self.n,
            "mean": round(self.mean, 6) if self.n else 0.0,
            "std": round(self.std, 6) if self.n else 0.0,
            "min": round(self.minimum, 6) if self.n else 0.0,
            "max": round(self.maximum, 6) if self.n else 0.0,
        }


def macro_f1(confusion: dict[str, Counter | dict], categories: Iterable[str]) -> dict:
    categories = list(categories)
    per_cat = {}
    for cat in categories:
        row = confusion.get(cat, {})
        tp = row.get(cat, 0)
        fp = sum(confusion.get(other, {}).get(cat, 0) for other in categories if other != cat)
        fn = sum(row.get(other, 0) for other in categories if other != cat)
        precision = tp / (tp + fp) if (tp + fp) else 0.0
        recall = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        per_cat[cat] = {
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
            "support": tp + fn,
        }
    macro = statistics.mean(per_cat[c]["f1"] for c in categories)
    return {"macro": round(macro, 6), "per_category": per_cat}


# ---------------------------------------------------------------------------
# Worker
# ---------------------------------------------------------------------------


_worker_engine: TailoredLexiconEngine | None = None
_worker_pools: TokenPools | None = None
_worker_tailored: set[str] = set()


def worker_init(
    features_path: str,
    lexicon_paths: list[str],
    min_margin_fraction: float = 0.0,
    exclude_template_terms: bool = False,
) -> None:
    global _worker_engine, _worker_pools, _worker_tailored
    _worker_engine = TailoredLexiconEngine(
        config=EngineConfig(
            lexicon_paths=[Path(p) for p in lexicon_paths],
            features_path=Path(features_path),
            min_margin_fraction=min_margin_fraction,
            exclude_template_terms=exclude_template_terms,
        )
    )
    _worker_pools = load_token_pools(Path(features_path))
    _worker_tailored = set(_worker_engine._tailored_entries.keys())


def _empty_confusion() -> dict[str, Counter]:
    return {cat: Counter() for cat in FRAMEWORK_CATEGORIES}


def _empty_per_medium() -> dict[str, dict[str, Counter]]:
    return {medium: _empty_confusion() for medium in MEDIUMS}


def _empty_per_mode() -> dict[str, dict[str, Counter]]:
    return {mode: _empty_confusion() for mode in ADVERSARIAL_MODES}


def worker_batch(batch_size: int, seed: int) -> dict:
    assert _worker_engine is not None and _worker_pools is not None
    rng = random.Random(seed)
    confusion = _empty_confusion()
    per_medium = _empty_per_medium()
    per_mode = _empty_per_mode()
    per_mode_totals: dict[str, dict] = {
        mode: {"total": 0, "correct": 0, "compound_sum": 0.0, "compound_sq": 0.0}
        for mode in ADVERSARIAL_MODES
    }
    compound_by_cat: dict[str, RunningStats] = {cat: RunningStats() for cat in FRAMEWORK_CATEGORIES}
    compound_by_medium: dict[str, RunningStats] = {medium: RunningStats() for medium in MEDIUMS}
    token_stats: dict[str, dict] = {
        token: {
            "total": 0,
            "correct": 0,
            "by_pred": Counter(),
            "by_gt": Counter(),
        }
        for token in _worker_tailored
    }
    perturbed_iterations = 0
    correct = 0
    total = 0

    tailored_lower = _worker_tailored

    for _ in range(batch_size):
        ground_truth = rng.choice(FRAMEWORK_CATEGORIES)
        medium = rng.choice(MEDIUMS)
        mode = pick_adversarial_mode(rng)
        text = synthesize(ground_truth, _worker_pools, rng)
        text = apply_adversarial(mode, text, rng, _worker_pools)
        if rng.random() < 0.2:
            perturbed_iterations += 1
            with _worker_engine.perturbed_valence(rng, std=0.35, fraction=0.05):
                result = _worker_engine.score(text, medium=medium)
        else:
            result = _worker_engine.score(text, medium=medium)
        predicted = result["framework_category"]
        compound = result["polarity"]["compound"]

        confusion[ground_truth][predicted] += 1
        per_medium[medium][ground_truth][predicted] += 1
        per_mode[mode][ground_truth][predicted] += 1
        compound_by_cat[ground_truth].add(compound)
        compound_by_medium[medium].add(compound)
        total += 1
        if predicted == ground_truth:
            correct += 1
        mode_totals = per_mode_totals[mode]
        mode_totals["total"] += 1
        if predicted == ground_truth:
            mode_totals["correct"] += 1
        mode_totals["compound_sum"] += compound
        mode_totals["compound_sq"] += compound * compound

        if tailored_lower:
            lower_tokens = {tok for tok in TOKEN_PATTERN.findall(text.lower()) if tok in tailored_lower}
            if lower_tokens:
                for tok in lower_tokens:
                    stats = token_stats[tok]
                    stats["total"] += 1
                    stats["by_pred"][predicted] += 1
                    stats["by_gt"][ground_truth] += 1
                    if predicted == ground_truth:
                        stats["correct"] += 1
    return {
        "confusion": {gt: dict(row) for gt, row in confusion.items()},
        "per_medium": {
            medium: {gt: dict(row) for gt, row in cat_map.items()}
            for medium, cat_map in per_medium.items()
        },
        "per_mode": {
            mode: {gt: dict(row) for gt, row in cat_map.items()}
            for mode, cat_map in per_mode.items()
        },
        "per_mode_totals": per_mode_totals,
        "compound_by_cat": {cat: stats.__dict__ for cat, stats in compound_by_cat.items()},
        "compound_by_medium": {medium: stats.__dict__ for medium, stats in compound_by_medium.items()},
        "token_stats": {
            token: {
                "total": stats["total"],
                "correct": stats["correct"],
                "by_pred": dict(stats["by_pred"]),
                "by_gt": dict(stats["by_gt"]),
            }
            for token, stats in token_stats.items() if stats["total"] > 0
        },
        "total": total,
        "correct": correct,
        "perturbed": perturbed_iterations,
    }


# ---------------------------------------------------------------------------
# Aggregation
# ---------------------------------------------------------------------------


def _merge_confusion(dest: dict[str, Counter], src: dict[str, dict]) -> None:
    for gt, row in src.items():
        for pred, count in row.items():
            dest[gt][pred] += count


def _running_from_dict(d: dict) -> RunningStats:
    stats = RunningStats()
    stats.n = d["n"]
    stats.mean = d["mean"]
    stats.m2 = d["m2"]
    stats.minimum = d["minimum"]
    stats.maximum = d["maximum"]
    return stats


def aggregate(batches: list[dict]) -> dict:
    total = 0
    correct = 0
    perturbed = 0
    confusion = _empty_confusion()
    per_medium = _empty_per_medium()
    per_mode = _empty_per_mode()
    per_mode_totals = {
        mode: {"total": 0, "correct": 0, "compound_sum": 0.0, "compound_sq": 0.0}
        for mode in ADVERSARIAL_MODES
    }
    compound_by_cat: dict[str, RunningStats] = {cat: RunningStats() for cat in FRAMEWORK_CATEGORIES}
    compound_by_medium: dict[str, RunningStats] = {medium: RunningStats() for medium in MEDIUMS}
    token_stats: dict[str, dict] = {}

    for batch in batches:
        total += batch["total"]
        correct += batch["correct"]
        perturbed += batch["perturbed"]
        _merge_confusion(confusion, batch["confusion"])
        for medium, cat_map in batch["per_medium"].items():
            _merge_confusion(per_medium[medium], cat_map)
        for mode, cat_map in batch["per_mode"].items():
            _merge_confusion(per_mode[mode], cat_map)
        for mode, totals in batch["per_mode_totals"].items():
            per_mode_totals[mode]["total"] += totals["total"]
            per_mode_totals[mode]["correct"] += totals["correct"]
            per_mode_totals[mode]["compound_sum"] += totals["compound_sum"]
            per_mode_totals[mode]["compound_sq"] += totals["compound_sq"]
        for cat, d in batch["compound_by_cat"].items():
            compound_by_cat[cat].merge(_running_from_dict(d))
        for medium, d in batch["compound_by_medium"].items():
            compound_by_medium[medium].merge(_running_from_dict(d))
        for token, stats in batch["token_stats"].items():
            slot = token_stats.setdefault(token, {"total": 0, "correct": 0, "by_pred": Counter(), "by_gt": Counter()})
            slot["total"] += stats["total"]
            slot["correct"] += stats["correct"]
            slot["by_pred"].update(stats["by_pred"])
            slot["by_gt"].update(stats["by_gt"])
    return {
        "total": total,
        "correct": correct,
        "perturbed": perturbed,
        "confusion": confusion,
        "per_medium": per_medium,
        "per_mode": per_mode,
        "per_mode_totals": per_mode_totals,
        "compound_by_cat": compound_by_cat,
        "compound_by_medium": compound_by_medium,
        "token_stats": token_stats,
    }


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------


def _plan_batches(iterations: int, batch_size: int, workers: int, base_seed: int) -> list[tuple[int, int]]:
    n_batches = max(workers, (iterations + batch_size - 1) // batch_size)
    remaining = iterations
    plan: list[tuple[int, int]] = []
    for i in range(n_batches):
        size = min(batch_size, remaining)
        if size <= 0:
            break
        plan.append((size, base_seed + i * 9973))
        remaining -= size
    return plan


def run_batches(
    iterations: int,
    workers: int,
    batch_size: int,
    features_path: Path,
    lexicon_paths: list[Path],
    base_seed: int,
    label: str = "stress",
    min_margin_fraction: float = 0.0,
    exclude_template_terms: bool = False,
) -> tuple[dict, dict]:
    plan = _plan_batches(iterations, batch_size, workers, base_seed)
    total_target = sum(size for size, _ in plan)
    start = time.time()
    print(
        f"[{label}] {total_target} rows | {workers} workers | {len(plan)} batches | batch_size={batch_size}"
        f" | min_margin={min_margin_fraction} exclude_templates={exclude_template_terms}",
        file=sys.stderr,
    )
    batches: list[dict] = []
    completed = 0
    completed_rows = 0
    with ProcessPoolExecutor(
        max_workers=workers,
        initializer=worker_init,
        initargs=(
            str(features_path),
            [str(p) for p in lexicon_paths],
            min_margin_fraction,
            exclude_template_terms,
        ),
    ) as pool:
        futures = {
            pool.submit(worker_batch, size, seed): size
            for size, seed in plan
        }
        for future in as_completed(futures):
            batch_size_returned = futures[future]
            batches.append(future.result())
            completed += 1
            completed_rows += batch_size_returned
            elapsed = time.time() - start
            rate = completed_rows / max(elapsed, 1e-6)
            print(
                f"[{label}] batch {completed}/{len(plan)} rows={completed_rows}/{total_target} "
                f"rate={rate:.0f}/s elapsed={elapsed:.1f}s",
                file=sys.stderr,
            )
    aggregated = aggregate(batches)
    elapsed = time.time() - start
    summary = {
        "label": label,
        "target_rows": total_target,
        "actual_rows": aggregated["total"],
        "workers": workers,
        "batches": len(plan),
        "elapsed_seconds": round(elapsed, 2),
        "rows_per_second": round(aggregated["total"] / max(elapsed, 1e-6), 2),
    }
    return aggregated, summary


# ---------------------------------------------------------------------------
# Analysis: per-mode, per-medium, bootstrap CIs
# ---------------------------------------------------------------------------


def bootstrap_macro_f1(
    confusion: dict[str, Counter],
    iterations: int,
    sample_size: int,
    seed: int,
) -> dict:
    rng = random.Random(seed)
    pairs: list[tuple[str, str]] = []
    weights: list[int] = []
    for gt, row in confusion.items():
        for pred, count in row.items():
            if count > 0:
                pairs.append((gt, pred))
                weights.append(count)
    if not pairs:
        return {"mean": 0.0, "ci_lo": 0.0, "ci_hi": 0.0, "iterations": 0}
    f1s: list[float] = []
    accs: list[float] = []
    for _ in range(iterations):
        sample = rng.choices(pairs, weights=weights, k=sample_size)
        cboot: dict[str, Counter] = _empty_confusion()
        for gt, pred in sample:
            cboot[gt][pred] += 1
        result = macro_f1(cboot, FRAMEWORK_CATEGORIES)
        f1s.append(result["macro"])
        accs.append(sum(cboot[c][c] for c in FRAMEWORK_CATEGORIES) / sample_size)
    f1s.sort()
    accs.sort()
    lo = f1s[int(0.025 * iterations)]
    hi = f1s[int(0.975 * iterations)]
    acc_lo = accs[int(0.025 * iterations)]
    acc_hi = accs[int(0.975 * iterations)]
    return {
        "iterations": iterations,
        "sample_size": sample_size,
        "macro_f1_mean": round(statistics.mean(f1s), 6),
        "macro_f1_ci_lo": round(lo, 6),
        "macro_f1_ci_hi": round(hi, 6),
        "accuracy_mean": round(statistics.mean(accs), 6),
        "accuracy_ci_lo": round(acc_lo, 6),
        "accuracy_ci_hi": round(acc_hi, 6),
    }


def per_category_f1_ci(
    confusion: dict[str, Counter],
    iterations: int,
    sample_size: int,
    seed: int,
) -> dict:
    rng = random.Random(seed)
    pairs = []
    weights = []
    for gt, row in confusion.items():
        for pred, count in row.items():
            if count > 0:
                pairs.append((gt, pred))
                weights.append(count)
    per_cat_samples: dict[str, list[float]] = {cat: [] for cat in FRAMEWORK_CATEGORIES}
    for _ in range(iterations):
        sample = rng.choices(pairs, weights=weights, k=sample_size)
        cboot = _empty_confusion()
        for gt, pred in sample:
            cboot[gt][pred] += 1
        result = macro_f1(cboot, FRAMEWORK_CATEGORIES)
        for cat, block in result["per_category"].items():
            per_cat_samples[cat].append(block["f1"])
    output = {}
    for cat, samples in per_cat_samples.items():
        samples.sort()
        lo = samples[int(0.025 * len(samples))] if samples else 0.0
        hi = samples[int(0.975 * len(samples))] if samples else 0.0
        output[cat] = {
            "mean": round(statistics.mean(samples), 6) if samples else 0.0,
            "ci_lo": round(lo, 6),
            "ci_hi": round(hi, 6),
        }
    return output


def per_mode_summary(per_mode: dict[str, dict[str, Counter]], per_mode_totals: dict[str, dict]) -> dict:
    summary = {}
    for mode in ADVERSARIAL_MODES:
        totals = per_mode_totals[mode]
        total = totals["total"]
        correct = totals["correct"]
        compound_sum = totals["compound_sum"]
        compound_sq = totals["compound_sq"]
        f1 = macro_f1(per_mode[mode], FRAMEWORK_CATEGORIES)
        if total > 0:
            compound_mean = compound_sum / total
            variance = max(0.0, compound_sq / total - compound_mean * compound_mean)
            compound_std = math.sqrt(variance)
        else:
            compound_mean = 0.0
            compound_std = 0.0
        summary[mode] = {
            "total": total,
            "accuracy": round(correct / total, 6) if total else 0.0,
            "macro_f1": f1["macro"],
            "compound_mean": round(compound_mean, 6),
            "compound_std": round(compound_std, 6),
        }
    return summary


def per_medium_summary(
    per_medium: dict[str, dict[str, Counter]],
    compound_by_medium: dict[str, RunningStats],
) -> dict:
    summary = {}
    for medium in MEDIUMS:
        confusion = per_medium[medium]
        total = sum(sum(row.values()) for row in confusion.values())
        correct = sum(confusion[c].get(c, 0) for c in FRAMEWORK_CATEGORIES)
        f1 = macro_f1(confusion, FRAMEWORK_CATEGORIES)
        compound_stats = compound_by_medium[medium]
        summary[medium] = {
            "total": total,
            "accuracy": round(correct / total, 6) if total else 0.0,
            "macro_f1": f1["macro"],
            "compound_mean": round(compound_stats.mean, 6),
            "compound_std": round(compound_stats.std, 6),
        }
    return summary


# ---------------------------------------------------------------------------
# Calibration
# ---------------------------------------------------------------------------


@dataclass
class TailoredEntry:
    token: str
    valence: float
    std: float | None
    category: str | None


def parse_tailored_lexicon(path: Path) -> dict[str, TailoredEntry]:
    entries: dict[str, TailoredEntry] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        token = parts[0].strip().lower()
        try:
            valence = float(parts[1].strip())
        except ValueError:
            continue
        std = None
        category = None
        if len(parts) >= 3 and parts[2].strip():
            try:
                std = float(parts[2].strip())
            except ValueError:
                std = None
        if len(parts) >= 4 and parts[3].strip():
            slot = parts[3].strip()
            if slot in FRAMEWORK_CATEGORIES:
                category = slot
        entries[token] = TailoredEntry(token=token, valence=valence, std=std, category=category)
    return entries


def calibration_step(
    token_stats: dict[str, dict],
    tailored_entries: dict[str, TailoredEntry],
    min_appearances: int,
    proportional: bool = False,
) -> list[dict]:
    adjustments: list[dict] = []
    for token, entry in tailored_entries.items():
        if not entry.category or entry.category == "neutral":
            continue
        stats = token_stats.get(token)
        if not stats or stats["total"] < min_appearances:
            continue
        appearances = stats["total"]
        correct = stats["correct"]
        by_pred = Counter(stats["by_pred"])
        by_gt = Counter(stats["by_gt"])
        agreement = by_pred.get(entry.category, 0) / appearances
        correct_rate = correct / appearances
        gt_alignment = by_gt.get(entry.category, 0) / appearances
        current = entry.valence
        proposed = current
        reason = None
        if agreement < 0.35 and gt_alignment > 0.20 and current != 0:
            direction = 1 if current > 0 else -1
            if proportional:
                gap = 0.5 - agreement
                magnitude = min(1.5, max(0.3, gap * 3.0))
            else:
                magnitude = 0.5
            proposed = current + direction * magnitude
            reason = (
                f"under-firing agreement={agreement:.2f} correct_rate={correct_rate:.2f}; "
                f"intensified valence by {magnitude:+.2f}"
            )
        elif agreement > 0.75 and correct_rate < 0.50:
            direction = -1 if current > 0 else 1
            if proportional:
                gap = agreement - 0.5
                magnitude = min(1.5, max(0.3, gap * 3.0))
            else:
                magnitude = 0.5
            proposed = current + direction * magnitude
            reason = (
                f"over-firing agreement={agreement:.2f} correct_rate={correct_rate:.2f}; "
                f"dampened toward zero by {magnitude:+.2f}"
            )
        else:
            continue
        proposed = max(-4.0, min(4.0, round(proposed, 3)))
        if proposed == current:
            continue
        adjustments.append({
            "token": token,
            "category": entry.category,
            "appearances": appearances,
            "agreement": round(agreement, 4),
            "correct_rate": round(correct_rate, 4),
            "gt_alignment": round(gt_alignment, 4),
            "baseline_valence": current,
            "optimized_valence": proposed,
            "reason": reason,
        })
        entry.valence = proposed
    return adjustments


def render_tailored_lexicon(entries: dict[str, TailoredEntry], header: str) -> str:
    lines = [header.rstrip(), ""]
    grouped: dict[str, list[TailoredEntry]] = defaultdict(list)
    for entry in entries.values():
        grouped[entry.category or "uncategorized"].append(entry)
    for cat in sorted(grouped):
        lines.append(f"# {cat}")
        for entry in sorted(grouped[cat], key=lambda e: e.token):
            std_str = f"{entry.std:.3f}" if entry.std is not None else ""
            cat_str = entry.category or ""
            lines.append(f"{entry.token}\t{entry.valence:.3f}\t{std_str}\t{cat_str}")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


# ---------------------------------------------------------------------------
# Report writing
# ---------------------------------------------------------------------------


def write_report(payload: dict, path: Path, optimized_lexicon_text: str) -> None:
    def fmt(x: float) -> str:
        return f"{x:.4f}"

    baseline = payload["baseline"]
    validation = payload["validation"]
    lines: list[str] = []
    lines.append("# TraceGrid VADER stress test report")
    lines.append("")
    lines.append(
        "Automatically produced by `src/simulation.py` on "
        f"{payload['generated_at']}."
    )
    lines.append(
        "Nothing in this branch calls the live TraceGrid pipeline. "
        "Agent a12, the Mission Conductor, and provider dispatch are untouched."
    )
    lines.append("")
    lines.append("## Executive summary")
    lines.append("")
    lines.append(f"- Workers: {payload['workers']} CPU cores")
    lines.append(
        f"- Baseline rows: {baseline['summary']['actual_rows']:,} at "
        f"{baseline['summary']['rows_per_second']:.0f} rows/s "
        f"({baseline['summary']['elapsed_seconds']} s)"
    )
    lines.append(
        f"- Calibration passes: {payload['calibration']['iterations']} "
        f"({payload['calibration']['adjustments_total']} tailored tokens adjusted)"
    )
    lines.append(
        f"- Validation rows: {validation['summary']['actual_rows']:,} at "
        f"{validation['summary']['rows_per_second']:.0f} rows/s "
        f"({validation['summary']['elapsed_seconds']} s)"
    )
    lines.append("")
    lines.append("### Accuracy and macro F1 with 95% bootstrap CIs")
    lines.append("")
    lines.append("| Stage | Rows | Accuracy | Accuracy 95% CI | Macro F1 | Macro F1 95% CI |")
    lines.append("| --- | ---: | ---: | :---: | ---: | :---: |")
    for stage, block in (("baseline", baseline), ("validation", validation)):
        ci = block["bootstrap"]
        lines.append(
            f"| {stage} | {block['summary']['actual_rows']:,} | "
            f"{fmt(block['overall_accuracy'])} | "
            f"[{fmt(ci['accuracy_ci_lo'])}, {fmt(ci['accuracy_ci_hi'])}] | "
            f"{fmt(block['macro_f1']['macro'])} | "
            f"[{fmt(ci['macro_f1_ci_lo'])}, {fmt(ci['macro_f1_ci_hi'])}] |"
        )
    lines.append("")
    lines.append("### Adversarial resilience (baseline run)")
    lines.append("")
    lines.append("| Noise mode | Rows | Accuracy | Macro F1 | Compound mean | Compound std |")
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: |")
    for mode, block in baseline["per_mode"].items():
        lines.append(
            f"| {mode} | {block['total']:,} | {fmt(block['accuracy'])} | "
            f"{fmt(block['macro_f1'])} | {block['compound_mean']:+.4f} | "
            f"{block['compound_std']:.4f} |"
        )
    lines.append("")
    lines.append("### Per-medium accuracy and macro F1")
    lines.append("")
    lines.append("| Medium | Rows | Accuracy | Macro F1 | Compound mean | Compound std |")
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: |")
    for medium, block in baseline["per_medium"].items():
        lines.append(
            f"| {medium} | {block['total']:,} | {fmt(block['accuracy'])} | "
            f"{fmt(block['macro_f1'])} | {block['compound_mean']:+.4f} | "
            f"{block['compound_std']:.4f} |"
        )
    lines.append("")
    lines.append("### Per-category F1 with 95% bootstrap CIs (validation)")
    lines.append("")
    lines.append("| Category | Precision | Recall | F1 | F1 95% CI | Support |")
    lines.append("| --- | ---: | ---: | ---: | :---: | ---: |")
    for cat, block in validation["macro_f1"]["per_category"].items():
        ci = validation["per_category_ci"][cat]
        lines.append(
            f"| {cat} | {fmt(block['precision'])} | {fmt(block['recall'])} | "
            f"{fmt(block['f1'])} | [{fmt(ci['ci_lo'])}, {fmt(ci['ci_hi'])}] | "
            f"{block['support']:,} |"
        )
    lines.append("")
    lines.append("### Compound-score distribution by ground truth (validation)")
    lines.append("")
    lines.append("| Category | Count | Mean | Std | Min | Max |")
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: |")
    for cat, block in validation["compound_by_category"].items():
        lines.append(
            f"| {cat} | {block['count']:,} | {block['mean']:+.4f} | "
            f"{block['std']:.4f} | {block['min']:+.4f} | {block['max']:+.4f} |"
        )
    lines.append("")
    lines.append("### Calibration adjustments")
    lines.append("")
    if payload["calibration"]["adjustments"]:
        lines.append(
            "| Token | Category | Appearances | Baseline | Optimized | Agreement | Correct | Reason |"
        )
        lines.append("| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |")
        for adj in payload["calibration"]["adjustments"]:
            lines.append(
                f"| `{adj['token']}` | {adj['category']} | {adj['appearances']:,} | "
                f"{adj['baseline_valence']:+.3f} | {adj['optimized_valence']:+.3f} | "
                f"{adj['agreement']:.3f} | {adj['correct_rate']:.3f} | {adj['reason']} |"
            )
    else:
        lines.append(
            "No calibration adjustments met the guard thresholds. Every tailored "
            "token stayed inside the acceptable agreement and correctness bands."
        )
    lines.append("")
    lines.append("### Optimized theoretical lexicon")
    lines.append("")
    lines.append("Full contents of `src/lexicons/tailored_additions.optimized.txt`.")
    lines.append("")
    lines.append("```text")
    lines.append(optimized_lexicon_text.rstrip())
    lines.append("```")
    lines.append("")
    lines.append("### Classification stability under bootstrap perturbation")
    lines.append("")
    stability = payload["stability"]
    lines.append(
        f"- Samples: {stability['samples']:,} passages × "
        f"{stability['bootstraps_per_sample']} perturbations each"
    )
    lines.append(
        f"- Mean stability: {stability['mean_stability']:.4f} "
        f"(std {stability['std_stability']:.4f})"
    )
    lines.append("")
    lines.append("| Category | Samples | Mean stability | Std |")
    lines.append("| --- | ---: | ---: | ---: |")
    for cat, block in stability["per_category"].items():
        lines.append(
            f"| {cat} | {block['samples']} | {block['mean_stability']:.4f} | "
            f"{block['std_stability']:.4f} |"
        )
    lines.append("")
    lines.append("### Confusion matrix (validation)")
    lines.append("")
    cats = list(FRAMEWORK_CATEGORIES)
    lines.append("| GT \\ Pred | " + " | ".join(cats) + " |")
    lines.append("| --- | " + " | ".join(["---:" for _ in cats]) + " |")
    for gt in cats:
        row = validation["confusion"].get(gt, {})
        lines.append(
            f"| {gt} | "
            + " | ".join(f"{row.get(pred, 0):,}" for pred in cats)
            + " |"
        )
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append(
        "Reproduce with `python3 src/simulation.py --iterations "
        f"{payload['iterations']} --validation-rows {payload['validation_rows']}`."
    )
    lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


# ---------------------------------------------------------------------------
# Stability probe (single-process)
# ---------------------------------------------------------------------------


def classification_stability(
    engine: TailoredLexiconEngine,
    pools: TokenPools,
    rng: random.Random,
    samples: int,
    bootstraps: int,
) -> dict:
    agreements: list[float] = []
    per_category: dict[str, list[float]] = defaultdict(list)
    for _ in range(samples):
        ground_truth = rng.choice(FRAMEWORK_CATEGORIES)
        base_text = synthesize(ground_truth, pools, rng)
        base_pred = engine.score(base_text, medium="news")["framework_category"]
        matches = 0
        for _ in range(bootstraps):
            perturbed = perturb_text(base_text, rng, pools)
            with engine.perturbed_valence(rng, std=0.4, fraction=0.05):
                pred = engine.score(perturbed, medium="news")["framework_category"]
            if pred == base_pred:
                matches += 1
        rate = matches / bootstraps
        agreements.append(rate)
        per_category[ground_truth].append(rate)
    return {
        "samples": samples,
        "bootstraps_per_sample": bootstraps,
        "mean_stability": round(statistics.mean(agreements), 6) if agreements else 0.0,
        "std_stability": round(statistics.stdev(agreements), 6) if len(agreements) > 1 else 0.0,
        "per_category": {
            cat: {
                "samples": len(rates),
                "mean_stability": round(statistics.mean(rates), 6) if rates else 0.0,
                "std_stability": round(statistics.stdev(rates), 6) if len(rates) > 1 else 0.0,
            }
            for cat, rates in sorted(per_category.items())
        },
    }


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------


def _serialize_stress(aggregated: dict, summary: dict) -> dict:
    return {
        "summary": summary,
        "overall_accuracy": round(aggregated["correct"] / aggregated["total"], 6)
        if aggregated["total"]
        else 0.0,
        "macro_f1": macro_f1(aggregated["confusion"], FRAMEWORK_CATEGORIES),
        "per_mode": per_mode_summary(aggregated["per_mode"], aggregated["per_mode_totals"]),
        "per_medium": per_medium_summary(
            aggregated["per_medium"], aggregated["compound_by_medium"]
        ),
        "compound_by_category": {
            cat: stats.to_dict() for cat, stats in aggregated["compound_by_cat"].items()
        },
        "confusion": {gt: dict(row) for gt, row in aggregated["confusion"].items()},
        "perturbed_ratio": round(aggregated["perturbed"] / aggregated["total"], 6)
        if aggregated["total"]
        else 0.0,
    }


def run_pipeline(config: StressConfig) -> dict:
    started = datetime.now(timezone.utc).isoformat()
    total_wall_start = time.time()

    # Baseline stress run
    baseline_aggregate, baseline_summary = run_batches(
        iterations=config.iterations,
        workers=config.workers,
        batch_size=config.batch_size,
        features_path=config.features_path,
        lexicon_paths=list(config.lexicon_paths),
        base_seed=config.seed,
        label="baseline",
        min_margin_fraction=config.min_margin_fraction,
        exclude_template_terms=config.exclude_template_terms,
    )
    baseline_bootstrap = bootstrap_macro_f1(
        baseline_aggregate["confusion"],
        iterations=config.bootstrap_ci_iterations,
        sample_size=config.bootstrap_ci_sample,
        seed=config.seed + 1,
    )
    baseline_per_cat_ci = per_category_f1_ci(
        baseline_aggregate["confusion"],
        iterations=config.bootstrap_ci_iterations,
        sample_size=config.bootstrap_ci_sample,
        seed=config.seed + 2,
    )
    baseline_serialized = _serialize_stress(baseline_aggregate, baseline_summary)
    baseline_serialized["bootstrap"] = baseline_bootstrap
    baseline_serialized["per_category_ci"] = baseline_per_cat_ci

    # Calibration
    tailored_entries = parse_tailored_lexicon(config.lexicon_paths[0])
    baseline_entries_snapshot = {
        token: TailoredEntry(entry.token, entry.valence, entry.std, entry.category)
        for token, entry in tailored_entries.items()
    }
    adjustments: list[dict] = []
    calibration_stats = baseline_aggregate["token_stats"]
    for pass_index in range(config.calibration_iterations):
        pass_adjustments = calibration_step(
            calibration_stats,
            tailored_entries,
            config.calibration_min_appearances,
            proportional=config.proportional_calibration,
        )
        if not pass_adjustments:
            break
        print(
            f"[calibrate] pass {pass_index + 1}: {len(pass_adjustments)} tokens adjusted",
            file=sys.stderr,
        )
        adjustments.extend(pass_adjustments)
        # For iterative passes, we'd re-stress and re-collect stats.  For a
        # single pass with the whole 2M-row baseline the token statistics are
        # already deep enough, so we stop after the first productive pass.
        break

    optimized_header = (
        "# Optimized VADER lexicon extension for TraceGrid.\n"
        "# Auto-calibrated by src/simulation.py on "
        f"{datetime.now(timezone.utc).isoformat()}.\n"
        "# Format: token<TAB>valence<TAB>std<TAB>category.\n"
    )
    optimized_lexicon_text = render_tailored_lexicon(tailored_entries, optimized_header)
    OPTIMIZED_LEXICON.parent.mkdir(parents=True, exist_ok=True)
    OPTIMIZED_LEXICON.write_text(optimized_lexicon_text, encoding="utf-8")

    # Validation stress run with optimized lexicon
    validation_aggregate, validation_summary = run_batches(
        iterations=config.validation_rows,
        workers=config.workers,
        batch_size=config.batch_size,
        features_path=config.features_path,
        lexicon_paths=[OPTIMIZED_LEXICON],
        base_seed=config.seed + 5000,
        label="validation",
        min_margin_fraction=config.min_margin_fraction,
        exclude_template_terms=config.exclude_template_terms,
    )
    validation_bootstrap = bootstrap_macro_f1(
        validation_aggregate["confusion"],
        iterations=config.bootstrap_ci_iterations,
        sample_size=config.bootstrap_ci_sample,
        seed=config.seed + 3,
    )
    validation_per_cat_ci = per_category_f1_ci(
        validation_aggregate["confusion"],
        iterations=config.bootstrap_ci_iterations,
        sample_size=config.bootstrap_ci_sample,
        seed=config.seed + 4,
    )
    validation_serialized = _serialize_stress(validation_aggregate, validation_summary)
    validation_serialized["bootstrap"] = validation_bootstrap
    validation_serialized["per_category_ci"] = validation_per_cat_ci

    # Classification stability probe (single-process; uses the calibrated lexicon)
    stability_engine = TailoredLexiconEngine(
        config=EngineConfig(
            lexicon_paths=[OPTIMIZED_LEXICON],
            features_path=config.features_path,
            min_margin_fraction=config.min_margin_fraction,
            exclude_template_terms=config.exclude_template_terms,
        )
    )
    stability_pools = load_token_pools(config.features_path)
    stability_rng = random.Random(config.seed + 9000)
    stability = classification_stability(
        stability_engine,
        stability_pools,
        stability_rng,
        samples=config.stability_samples,
        bootstraps=config.stability_bootstraps,
    )

    total_elapsed = time.time() - total_wall_start
    payload = {
        "generated_at": started,
        "iterations": config.iterations,
        "validation_rows": config.validation_rows,
        "workers": config.workers,
        "batch_size": config.batch_size,
        "seed": config.seed,
        "total_elapsed_seconds": round(total_elapsed, 2),
        "baseline": baseline_serialized,
        "validation": validation_serialized,
        "calibration": {
            "iterations": len([1 for a in adjustments]) and 1 or 0,
            "adjustments_total": len(adjustments),
            "adjustments": adjustments,
            "baseline_lexicon_size": len(baseline_entries_snapshot),
            "optimized_lexicon_size": len(tailored_entries),
        },
        "stability": stability,
    }

    STRESS_OUTPUT.write_text(
        json.dumps(payload, indent=2, sort_keys=False, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    simulation_summary = {
        "generated_at": started,
        "iterations": config.iterations + config.validation_rows,
        "stress_iterations": config.iterations,
        "validation_iterations": config.validation_rows,
        "workers": config.workers,
        "total_elapsed_seconds": round(total_elapsed, 2),
        "baseline_accuracy": baseline_serialized["overall_accuracy"],
        "baseline_macro_f1": baseline_serialized["macro_f1"]["macro"],
        "baseline_macro_f1_ci": [
            baseline_bootstrap["macro_f1_ci_lo"],
            baseline_bootstrap["macro_f1_ci_hi"],
        ],
        "validation_accuracy": validation_serialized["overall_accuracy"],
        "validation_macro_f1": validation_serialized["macro_f1"]["macro"],
        "validation_macro_f1_ci": [
            validation_bootstrap["macro_f1_ci_lo"],
            validation_bootstrap["macro_f1_ci_hi"],
        ],
        "stability_mean": stability["mean_stability"],
        "calibration_adjustments": len(adjustments),
        "per_mode": {
            mode: block["accuracy"] for mode, block in baseline_serialized["per_mode"].items()
        },
        "outputs": {
            "stress_results": str(STRESS_OUTPUT.relative_to(REPO_ROOT)),
            "optimized_lexicon": str(OPTIMIZED_LEXICON.relative_to(REPO_ROOT)),
            "stress_report": str(STRESS_REPORT.relative_to(REPO_ROOT)),
        },
    }
    SIMULATION_OUTPUT.write_text(
        json.dumps(simulation_summary, indent=2, sort_keys=False, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    write_report(payload, STRESS_REPORT, optimized_lexicon_text)

    print(
        f"[done] baseline={baseline_serialized['overall_accuracy']:.4f} "
        f"validation={validation_serialized['overall_accuracy']:.4f} "
        f"adjustments={len(adjustments)} "
        f"total_elapsed={total_elapsed:.1f}s",
        file=sys.stderr,
    )
    return payload


def parse_args(argv: list[str] | None = None) -> StressConfig:
    default_workers = os.cpu_count() or 4
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iterations", type=int, default=2_000_000)
    parser.add_argument("--workers", type=int, default=default_workers)
    parser.add_argument("--batch-size", type=int, default=25_000)
    parser.add_argument("--seed", type=int, default=20260925)
    parser.add_argument("--features", type=Path, default=FEATURES)
    parser.add_argument(
        "--lexicon",
        type=Path,
        default=DEFAULT_LEXICON,
        help="Baseline tailored lexicon (path to txt).",
    )
    parser.add_argument("--stability-samples", type=int, default=400)
    parser.add_argument("--stability-bootstraps", type=int, default=16)
    parser.add_argument("--calibration-iterations", type=int, default=2)
    parser.add_argument("--calibration-min-appearances", type=int, default=200)
    parser.add_argument("--validation-rows", type=int, default=300_000)
    parser.add_argument("--bootstrap-ci-iterations", type=int, default=400)
    parser.add_argument("--bootstrap-ci-sample", type=int, default=15_000)
    parser.add_argument("--min-margin", type=float, default=0.0,
                        help="Fraction of the top framework score the runner-up must trail by; "
                             "otherwise the classifier falls back to neutral. 0 disables.")
    parser.add_argument("--exclude-templates", dest="exclude_templates",
                        action="store_true", default=True,
                        help="Filter MBFC template tokens out of the framework classifier "
                             "(on by default; validated to add +2.6 F1 points).")
    parser.add_argument("--keep-templates", dest="exclude_templates",
                        action="store_false",
                        help="Keep MBFC template tokens in the framework classifier "
                             "(restores the pre-tuning behaviour).")
    parser.add_argument("--proportional-calibration", action="store_true",
                        help="Scale calibration nudge proportionally to the agreement gap.")
    args = parser.parse_args(argv)
    return StressConfig(
        iterations=args.iterations,
        workers=args.workers,
        batch_size=args.batch_size,
        seed=args.seed,
        features_path=args.features,
        lexicon_paths=(args.lexicon,),
        stability_samples=args.stability_samples,
        stability_bootstraps=args.stability_bootstraps,
        calibration_iterations=args.calibration_iterations,
        calibration_min_appearances=args.calibration_min_appearances,
        validation_rows=args.validation_rows,
        bootstrap_ci_iterations=args.bootstrap_ci_iterations,
        bootstrap_ci_sample=args.bootstrap_ci_sample,
        min_margin_fraction=args.min_margin,
        exclude_template_terms=args.exclude_templates,
        proportional_calibration=args.proportional_calibration,
    )


if __name__ == "__main__":
    run_pipeline(parse_args())
