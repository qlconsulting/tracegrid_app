"""Large-scale stress simulation of the GRIDLOCK formula on generated missions.

It measures stability across conditions and surfaces systematic failures (capabilities most often missed or added).
Its mix (``PLAN``) also defines the simulated gold set that gates initial implementation (``calibrate``); only real
missions labelled by the owner can show real-world accuracy. Nothing here changes the lexicon; fixes go through the
word and methodology policy.
"""
from __future__ import annotations

import json
import random
import sys
import time
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

from .build import DATA
from .evaluate import CONDITIONS, TODAY, Generator, minimal_intake
from .formula import Router

PLAN = (("realistic", 0.30), ("noisy", 0.10), ("vague wording", 0.10), ("held-out paraphrases only", 0.10),
        ("worst case: 3 of 5 W's only", 0.20), ("worst case with typos and shorthand", 0.20))
RESULTS_PATH = DATA / "eval" / "simulation.json"


def _worker(task: tuple[str, int, int]) -> tuple[str, Counter, Counter, Counter]:
    name, count, seed = task
    router, generator = Router.load(today=TODAY), Generator.load()
    condition = next((item for item in CONDITIONS if item.name == name), None)
    rng = random.Random(seed)
    stats, missed, extra = Counter(), Counter(), Counter()
    for _ in range(count):
        if condition:
            intake, truth, _ = generator.intake(rng, condition)
        else:
            intake, truth, _ = minimal_intake(generator, rng, 0.15 if "typos" in name else 0.0)
        needed = router.decide(intake).capabilities
        hit = len(needed & truth)
        stats.update({"missions": 1, "exact": needed == truth, "empty": not needed})
        stats["recall"] += hit / len(truth)
        stats["precision"] += hit / len(needed) if needed else 0.0
        missed.update(truth - needed)
        extra.update(needed - truth)
    return name, stats, missed, extra


def run(total: int = 5_000_000, workers: int = 4, seed: int = 2026, chunk: int = 25_000, path: Path = RESULTS_PATH) -> dict:
    tasks = []
    for name, share in PLAN:
        remaining = int(total * share)
        while remaining > 0:
            tasks.append((name, min(chunk, remaining), seed + len(tasks)))
            remaining -= chunk
    totals = {name: [Counter(), Counter(), Counter()] for name, _ in PLAN}
    started = time.time()
    with Pool(workers) as pool:
        for done, (name, stats, missed, extra) in enumerate(pool.imap_unordered(_worker, tasks), start=1):
            for bucket, part in zip(totals[name], (stats, missed, extra)):
                bucket.update(part)
            finished = sum(bucket[0]["missions"] for bucket in totals.values())
            print(f"{finished:,} of {total:,} missions after {time.time() - started:,.0f}s", flush=True)
    report = {"missions": total, "seconds": round(time.time() - started), "note": "Stress test on generated missions. It does not satisfy the gold test.",
              "conditions": {name: {"missions": stats["missions"], "exact": round(stats["exact"] / stats["missions"], 4),
                                    "precision": round(stats["precision"] / stats["missions"], 4), "recall": round(stats["recall"] / stats["missions"], 4),
                                    "no_capability": round(stats["empty"] / stats["missions"], 4),
                                    "most_missed": dict(missed.most_common(8)), "most_added": dict(extra.most_common(8))}
                             for name, (stats, missed, extra) in totals.items()}}
    path.write_text(json.dumps(report, indent=1) + "\n")
    return report


if __name__ == "__main__":
    print(json.dumps(run(int(sys.argv[1]) if len(sys.argv) > 1 else 5_000_000), indent=1)["conditions"] if False else json.dumps(run(int(sys.argv[1]) if len(sys.argv) > 1 else 5_000_000)["conditions"], indent=1))
