"""Industrial Monte Carlo harness for ``TailoredLexiconEngine``.

Runs 100,000 synthetic passages by default.  For each iteration:

1. Picks a ground-truth framework category from ``FRAMEWORK_CATEGORIES``.
2. Blends discriminative tokens from that category with neutral filler
   sampled from the audit's ``extracted_features.json``.
3. Injects an entity target (country, outlet, or actor).
4. Applies bootstrap-style punctuation and capitalization variations.
5. Optionally perturbs a random subset of VADER valence weights inside a
   reversible snapshot so scoring uncertainty is exercised.
6. Scores the passage through ``TailoredLexiconEngine``.

Progress metrics land in ``src/simulation_results.json`` and are printed
every ``--progress-every`` iterations.
"""

from __future__ import annotations

import argparse
import json
import random
import re
import statistics
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.engine import (  # noqa: E402
    FRAMEWORK_CATEGORIES,
    MEDIUM_THRESHOLDS,
    TailoredLexiconEngine,
    TOKEN_PATTERN,
)


ROOT = Path(__file__).resolve().parent
FEATURES = ROOT / "analysis" / "extracted_features.json"
OUTPUT = ROOT / "simulation_results.json"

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


@dataclass
class SimulationConfig:
    iterations: int = 100_000
    seed: int = 20260925
    progress_every: int = 5_000
    features_path: Path = FEATURES
    output_path: Path = OUTPUT
    stability_samples: int = 500
    stability_bootstraps: int = 20
    perturb_probability: float = 0.2
    perturb_std: float = 0.35
    perturb_fraction: float = 0.05
    ground_truth_categories: tuple[str, ...] = FRAMEWORK_CATEGORIES


@dataclass
class TokenPools:
    per_category: dict[str, list[str]] = field(default_factory=dict)
    per_category_bigram: dict[str, list[str]] = field(default_factory=dict)
    neutral_fill: list[str] = field(default_factory=list)
    all_terms: set[str] = field(default_factory=set)


def _is_clean_unigram(term: str) -> bool:
    if " " in term:
        return False
    if term in NEUTRAL_STOPWORDS:
        return False
    if not re.fullmatch(r"[a-z][a-z'-]{2,}", term):
        return False
    return True


def _is_clean_bigram(term: str) -> bool:
    parts = term.split(" ")
    if len(parts) != 2:
        return False
    return all(_is_clean_unigram(part) or part.isalpha() for part in parts)


def load_token_pools(features_path: Path) -> TokenPools:
    data = json.loads(features_path.read_text(encoding="utf-8"))
    contrast = data.get("variations_vs_neutral", {})
    tfidf = data.get("categories", {})

    pools = TokenPools()

    for category in FRAMEWORK_CATEGORIES:
        entries = contrast.get(category, [])
        unigrams: list[str] = []
        bigrams: list[str] = []
        for entry in entries:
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
        pools.all_terms.update(pools.per_category[category])
        pools.all_terms.update(pools.per_category_bigram[category])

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
    pools.all_terms.update(pools.neutral_fill)
    return pools


def _sample(rng: random.Random, choices: list[str], k: int) -> list[str]:
    if not choices:
        return []
    if k <= 0:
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

    tokens: list[str] = []
    tokens.extend(_sample(rng, category_terms, signal_count))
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
    insert_at = rng.randint(0, len(tokens))
    tokens.insert(insert_at, entity)

    if rng.random() < 0.1:
        prefix = rng.choice(CLICKBAIT_STARTERS)
        tokens.insert(0, prefix)

    if rng.random() < 0.15 and tokens:
        idx = rng.randrange(len(tokens))
        tokens[idx] = tokens[idx].upper()

    text = " ".join(tokens)
    text = re.sub(r"\s+", " ", text).strip()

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


def macro_f1(confusion: dict[str, Counter], categories: tuple[str, ...]) -> dict:
    per_category: dict[str, dict] = {}
    for cat in categories:
        tp = confusion[cat][cat]
        fp = sum(confusion[other][cat] for other in categories if other != cat)
        fn = sum(confusion[cat][other] for other in categories if other != cat)
        precision = tp / (tp + fp) if (tp + fp) else 0.0
        recall = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        per_category[cat] = {
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1": round(f1, 6),
            "support": tp + fn,
        }
    macro = statistics.mean([per_category[c]["f1"] for c in categories])
    return {"per_category": per_category, "macro": round(macro, 6)}


def classification_stability(
    engine: TailoredLexiconEngine,
    pools: TokenPools,
    rng: random.Random,
    samples: int,
    bootstraps: int,
) -> dict:
    agreements: list[float] = []
    per_category_stability: dict[str, list[float]] = defaultdict(list)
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
        per_category_stability[ground_truth].append(rate)
    summary = {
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
            for cat, rates in sorted(per_category_stability.items())
        },
    }
    return summary


def run(config: SimulationConfig) -> dict:
    rng = random.Random(config.seed)
    engine = TailoredLexiconEngine()
    pools = load_token_pools(config.features_path)

    empty_categories = [c for c in FRAMEWORK_CATEGORIES if not pools.per_category.get(c)]
    if empty_categories:
        raise SystemExit(f"empty token pool for: {empty_categories}")

    confusion: dict[str, Counter] = {cat: Counter() for cat in FRAMEWORK_CATEGORIES}
    per_medium_confusion: dict[str, dict[str, Counter]] = {
        medium: {cat: Counter() for cat in FRAMEWORK_CATEGORIES} for medium in MEDIUMS
    }
    compound_by_category: dict[str, list[float]] = defaultdict(list)
    compound_by_medium: dict[str, list[float]] = defaultdict(list)
    correct = 0
    total = 0
    perturbed_iterations = 0
    progress_log: list[dict] = []

    start = time.time()
    print(
        f"[start] iterations={config.iterations} seed={config.seed} pools="
        + ",".join(f"{c}:{len(pools.per_category[c])}" for c in FRAMEWORK_CATEGORIES),
        file=sys.stderr,
    )

    for i in range(1, config.iterations + 1):
        ground_truth = rng.choice(config.ground_truth_categories)
        medium = rng.choice(MEDIUMS)
        text = synthesize(ground_truth, pools, rng)
        if rng.random() < config.perturb_probability:
            perturbed_iterations += 1
            with engine.perturbed_valence(
                rng, std=config.perturb_std, fraction=config.perturb_fraction
            ):
                result = engine.score(text, medium=medium)
        else:
            result = engine.score(text, medium=medium)
        predicted = result["framework_category"]
        compound = result["polarity"]["compound"]
        confusion[ground_truth][predicted] += 1
        per_medium_confusion[medium][ground_truth][predicted] += 1
        compound_by_category[ground_truth].append(compound)
        compound_by_medium[medium].append(compound)
        total += 1
        if predicted == ground_truth:
            correct += 1
        if i % config.progress_every == 0:
            elapsed = time.time() - start
            snapshot = {
                "iteration": i,
                "accuracy_so_far": round(correct / total, 6),
                "elapsed_seconds": round(elapsed, 2),
                "iterations_per_second": round(i / max(elapsed, 1e-6), 2),
                "perturbed_ratio": round(perturbed_iterations / total, 6),
            }
            progress_log.append(snapshot)
            print(
                f"[progress] iter={i}/{config.iterations} "
                f"acc={snapshot['accuracy_so_far']:.4f} "
                f"rate={snapshot['iterations_per_second']:.1f}/s "
                f"elapsed={snapshot['elapsed_seconds']:.1f}s",
                file=sys.stderr,
            )

    macro = macro_f1(confusion, FRAMEWORK_CATEGORIES)

    per_category_compound = {}
    for cat in FRAMEWORK_CATEGORIES:
        values = compound_by_category.get(cat, [])
        per_category_compound[cat] = {
            "count": len(values),
            "mean": round(statistics.mean(values), 6) if values else 0.0,
            "std": round(statistics.stdev(values), 6) if len(values) > 1 else 0.0,
            "min": round(min(values), 6) if values else 0.0,
            "max": round(max(values), 6) if values else 0.0,
        }

    per_medium_summary = {}
    for medium in MEDIUMS:
        cm = per_medium_confusion[medium]
        m_total = sum(sum(row.values()) for row in cm.values())
        m_correct = sum(cm[cat][cat] for cat in FRAMEWORK_CATEGORIES)
        m_macro = macro_f1(cm, FRAMEWORK_CATEGORIES)
        compound_values = compound_by_medium[medium]
        per_medium_summary[medium] = {
            "total": m_total,
            "accuracy": round(m_correct / m_total, 6) if m_total else 0.0,
            "macro_f1": m_macro["macro"],
            "compound_mean": round(statistics.mean(compound_values), 6) if compound_values else 0.0,
            "compound_std": round(statistics.stdev(compound_values), 6) if len(compound_values) > 1 else 0.0,
        }

    print("[stability] running bootstrap probe", file=sys.stderr)
    stability = classification_stability(
        engine,
        pools,
        rng,
        samples=config.stability_samples,
        bootstraps=config.stability_bootstraps,
    )

    elapsed = time.time() - start
    output = {
        "run_metadata": {
            "iterations": config.iterations,
            "seed": config.seed,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_elapsed_seconds": round(elapsed, 2),
            "engine_summary": engine.summary(),
            "perturbation": {
                "probability": config.perturb_probability,
                "std": config.perturb_std,
                "fraction": config.perturb_fraction,
                "actual_ratio": round(perturbed_iterations / total, 6) if total else 0.0,
            },
        },
        "overall_accuracy": round(correct / total, 6) if total else 0.0,
        "macro_f1": macro,
        "confusion_matrix": {
            gt: {predicted: count for predicted, count in sorted(row.items())}
            for gt, row in confusion.items()
        },
        "per_medium": per_medium_summary,
        "compound_by_category": per_category_compound,
        "classification_stability": stability,
        "progress_log": progress_log,
    }
    config.output_path.write_text(
        json.dumps(output, indent=2, sort_keys=False, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        f"[done] wrote {config.output_path} in {elapsed:.1f}s "
        f"acc={output['overall_accuracy']:.4f} macro_f1={macro['macro']:.4f} "
        f"stability={stability['mean_stability']:.4f}",
        file=sys.stderr,
    )
    return output


def parse_args(argv: list[str] | None = None) -> SimulationConfig:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iterations", type=int, default=100_000)
    parser.add_argument("--seed", type=int, default=20260925)
    parser.add_argument("--progress-every", type=int, default=5_000)
    parser.add_argument("--features", type=Path, default=FEATURES)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--stability-samples", type=int, default=500)
    parser.add_argument("--stability-bootstraps", type=int, default=20)
    parser.add_argument("--perturb-probability", type=float, default=0.2)
    parser.add_argument("--perturb-std", type=float, default=0.35)
    parser.add_argument("--perturb-fraction", type=float, default=0.05)
    args = parser.parse_args(argv)
    return SimulationConfig(
        iterations=args.iterations,
        seed=args.seed,
        progress_every=args.progress_every,
        features_path=args.features,
        output_path=args.output,
        stability_samples=args.stability_samples,
        stability_bootstraps=args.stability_bootstraps,
        perturb_probability=args.perturb_probability,
        perturb_std=args.perturb_std,
        perturb_fraction=args.perturb_fraction,
    )


if __name__ == "__main__":
    run(parse_args())
