"""The simulated gold set: proof-of-concept calibration before initial implementation.

The owner authorized calibrating GRIDLOCK on generated missions until real ones exist. The gold set is frozen in a
file, generated once from its own seed with the stress mix fixed before calibration began (``simulate.PLAN``), and
scored only to measure; tuning uses separate development samples. It proves the formula and lexicon on generated
missions, not real-world accuracy: after initial implementation, live production missions take over.
"""
from __future__ import annotations

import json
import random
from collections import Counter
from dataclasses import asdict
from pathlib import Path

from .build import DATA, GOLD_MINIMUM, GOLD_TARGET
from .evaluate import CONDITIONS, TODAY, Generator, minimal_intake
from .formula import Intake, Router
from .simulate import PLAN

SIMULATED_GOLD_PATH = DATA / "eval" / "gold-simulated.jsonl"
GOLD_SEED = 20260927
DEV_SEED = 555


def missions(total: int, seed: int, generator: Generator | None = None) -> list[tuple[str, Intake, frozenset[str]]]:
    """Generated missions in the fixed mix, each with its condition and answer."""
    generator = generator or Generator.load()
    rng = random.Random(seed)
    conditions = {condition.name: condition for condition in CONDITIONS}
    found = []
    for name, share in PLAN:
        for _ in range(round(total * share)):
            if name in conditions:
                intake, truth, _ = generator.intake(rng, conditions[name])
            else:
                intake, truth, _ = minimal_intake(generator, rng, 0.15 if "typos" in name else 0.0)
            found.append((name, intake, truth))
    return found


def write_gold(total: int = 2000, path: Path = SIMULATED_GOLD_PATH, seed: int = GOLD_SEED) -> int:
    rows = missions(total, seed)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w") as handle:
        for index, (name, intake, truth) in enumerate(rows, start=1):
            handle.write(json.dumps({"id": f"sim-{index:05d}", "condition": name, "intake": asdict(intake), "expected": sorted(truth)}) + "\n")
    return len(rows)


def read_gold(path: Path = SIMULATED_GOLD_PATH) -> list[tuple[str, Intake, frozenset[str]]]:
    rows = []
    for line in path.read_text().splitlines():
        row = json.loads(line)
        fields = {key: tuple(tuple(item) if isinstance(item, list) else item for item in value) if isinstance(value, list) else value
                  for key, value in row["intake"].items()}
        rows.append((row["condition"], Intake(**fields), frozenset(row["expected"])))
    return rows


def score(rows: list[tuple[str, Intake, frozenset[str]]], router: Router | None = None) -> dict:
    """Exact match overall and per condition, with precision, recall and the capabilities most often missed or added."""
    router = router or Router.load(today=TODAY)
    totals: dict[str, Counter] = {}
    missed, added = Counter(), Counter()
    for name, intake, truth in rows:
        decided = router.decide(intake).capabilities
        hit = len(decided & truth)
        for key in (name, "all"):
            record = totals.setdefault(key, Counter())
            record["missions"] += 1
            record["exact"] += decided == truth
            record["precision"] += hit / len(decided) if decided else 0.0
            record["recall"] += hit / len(truth)
        missed.update(truth - decided)
        added.update(decided - truth)
    summary = {name: {"missions": record["missions"], **{key: round(record[key] / record["missions"], 4) for key in ("exact", "precision", "recall")}}
               for name, record in totals.items()}
    overall = summary["all"]
    return {"lexicon": router.version, "learned_standard": router.standard or None, "missions": overall["missions"], "exact": overall["exact"],
            "target": GOLD_TARGET, "met": overall["missions"] >= GOLD_MINIMUM and overall["exact"] >= GOLD_TARGET,
            "conditions": {name: value for name, value in summary.items() if name != "all"},
            "most_missed": dict(missed.most_common(10)), "most_added": dict(added.most_common(10))}


def evaluate(path: Path = SIMULATED_GOLD_PATH, router: Router | None = None) -> dict:
    return score(read_gold(path), router)


def development(total: int = 3000, seed: int = DEV_SEED, router: Router | None = None) -> dict:
    """The same mix drawn from a separate seed, for tuning without touching the gold set."""
    return score(missions(total, seed), router)
