"""Multi-cultural benchmark ingestion (Step 4).

Loads the three culturally distinct sample sets that ship with the sandbox and
exposes them through a single ``load_benchmarks()`` entry point.  Each sample
carries its ISO 639-3 language code, English gloss, expected sentiment, and a
feature tag so downstream steps can drive fine-grained tests.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path


BENCHMARK_DIR = Path(__file__).resolve().parent / "benchmarks"


@dataclass
class BenchmarkSample:
    id: str
    family: str
    language: str
    text: str
    gloss: str
    expected_polarity: str
    feature: str


@dataclass
class BenchmarkSet:
    family: str
    source_note: str
    samples: list[BenchmarkSample] = field(default_factory=list)


def _load_file(path: Path) -> BenchmarkSet:
    payload = json.loads(path.read_text(encoding="utf-8"))
    samples = [
        BenchmarkSample(family=payload["family"], **row)
        for row in payload["samples"]
    ]
    return BenchmarkSet(
        family=payload["family"],
        source_note=payload["source_note"],
        samples=samples,
    )


def load_benchmarks() -> list[BenchmarkSet]:
    return [
        _load_file(BENCHMARK_DIR / "austronesian_nusax.json"),
        _load_file(BENCHMARK_DIR / "afroasiatic_sib200.json"),
        _load_file(BENCHMARK_DIR / "agglutinative_giellalt.json"),
    ]


def flatten_samples(sets: list[BenchmarkSet]) -> list[BenchmarkSample]:
    return [sample for benchmark in sets for sample in benchmark.samples]


def unique_languages(sets: list[BenchmarkSet]) -> list[str]:
    return sorted({sample.language for benchmark in sets for sample in benchmark.samples})
