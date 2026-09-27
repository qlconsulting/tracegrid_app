"""How GRIDLOCK learns from mission runs without giving up its anti-hallucination rules.

Each finished mission can append an observation to an append-only ledger: the words its intake used that the lexicon
did not know, and the capabilities that actually served the mission (those the owner approved or whose agents returned
accepted evidence). Every build recomputes, deterministically, how consistently each new word goes with each
capability. A word that meets every bar joins the lexicon as an ``observed`` term, rated like any other, but capped
below the trigger threshold: it can support a decision and never make one alone. The same pairs go to the review sheet,
and once two people rate them their ratings decide, as for every term. A word whose association weakens drops out on
the next build, so the lexicon follows changing terms and realities without unreviewed words deciding anything.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .text import STOP_WORDS, singular, tokenize

LEDGER_PATH = Path(__file__).resolve().parents[3] / "data" / "routing" / "learning" / "observations.jsonl"
MIN_MISSIONS = 10
MIN_SUBJECTS = 2
MIN_CONFIDENCE = 0.8
# No single account may supply more than half of a pair's support, so one account cannot teach the lexicon a word.
MAX_SUBJECT_SHARE = 0.5
# Words surfaced by agents, rather than typed by owners, may be model output: they count only when validation accepted
# the run, and at half weight.
AGENT_WEIGHT = 0.5
# Personal data, identifiers and handles are never learned.
INADMISSIBLE = re.compile(r"[\d@#/\\:]|^https?|^www|\.(?:com|org|net|gov|io)$")


POLICY_PATH = LEDGER_PATH.parents[1] / "policy.json"
POLICY_THRESHOLDS = {"minMissions": "MIN_MISSIONS", "minSubjects": "MIN_SUBJECTS", "minConfidence": "MIN_CONFIDENCE",
                     "maxSubjectShare": "MAX_SUBJECT_SHARE", "agentWeight": "AGENT_WEIGHT", "observedCap": "OBSERVED_CAP"}


def policy_review(path: Path = POLICY_PATH) -> list[str]:
    """The quick safeguard review every run performs: the word and methodology policy must exist and the thresholds this
    code enforces must match it. Any problem means no learned term is admitted on this run."""
    if not path.exists():
        return [f"The word and methodology policy is missing ({path.name})."]
    thresholds = json.loads(path.read_text()).get("thresholds", {})
    return [f"{name} is {globals()[constant]} in code but {thresholds.get(name)} in the policy." for name, constant in POLICY_THRESHOLDS.items()
            if thresholds.get(name) != globals()[constant]]


def admissible(term: str, excluded: frozenset[str] = frozenset()) -> bool:
    words = term.split()
    return all(not INADMISSIBLE.search(word) and word not in excluded for word in words)
# 3.2 x 0.75 = 2.4, just under the 2.5 threshold: an observed term supports a decision but never decides alone.
OBSERVED_CAP = 3.2


@dataclass(frozen=True)
class Observation:
    mission: str
    subject: str
    at: str
    terms: tuple[str, ...]
    served: tuple[str, ...]
    source: str = "mission-run"
    validated: bool = True


def unknown_terms(text: str, known: frozenset[str], excluded: frozenset[str] = frozenset()) -> tuple[str, ...]:
    """Words and word pairs the lexicon does not know, keyed singular, in first-seen order. ``excluded`` holds the
    mission's own names and places, which describe this mission rather than the language owners use."""
    words = [singular(word) for word in tokenize(text)]
    fresh = [word for word in words if word.isalpha() and len(word) >= 3 and word not in known and word not in STOP_WORDS and admissible(word, excluded)]
    pairs = [f"{first} {second}" for first, second in zip(words, words[1:])
             if (first in fresh or second in fresh) and first not in STOP_WORDS and second not in STOP_WORDS and admissible(f"{first} {second}", excluded)]
    return tuple(dict.fromkeys(fresh + pairs))


def observe(mission_id: str, subject: str, text: str, served: list[str], known: frozenset[str], source: str = "mission-run",
            at: datetime | None = None, path: Path = LEDGER_PATH, excluded: frozenset[str] = frozenset(), validated: bool = True) -> Observation:
    """Append one mission's observation. The subject is stored only as a one-way hash."""
    record = Observation(mission=mission_id, subject=hashlib.sha256(subject.encode()).hexdigest()[:16],
                         at=(at or datetime.now(timezone.utc)).isoformat(timespec="seconds"), terms=unknown_terms(text, known, excluded),
                         served=tuple(sorted(set(served))), source=source, validated=validated)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a") as handle:
        handle.write(json.dumps(record.__dict__) + "\n")
    return record


def read_ledger(path: Path = LEDGER_PATH) -> list[Observation]:
    if not path.exists():
        return []
    rows = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    latest: dict[str, dict] = {}
    for row in rows:
        latest[row["mission"]] = row
    return [Observation(row["mission"], row["subject"], row["at"], tuple(row["terms"]), tuple(row["served"]), row.get("source", "mission-run"),
                        row.get("validated", True)) for row in latest.values()]


@dataclass(frozen=True)
class Learned:
    term: str
    capability: str
    missions: int
    subjects: int
    confidence: float

    @property
    def rating(self) -> float:
        return round(min(OBSERVED_CAP, 4 * self.confidence * min(1.0, self.missions / (2 * MIN_MISSIONS))), 2)


def learned_terms(observations: list[Observation], capabilities: set[str]) -> tuple[list[Learned], list[Learned]]:
    """Pairs that meet every bar (kept as observed terms) and pairs still short of one (sent to review). A mission's
    latest observation counts once, so a rerun corrects rather than doubles its evidence."""
    missions: Counter[str] = Counter()
    together: dict[tuple[str, str], float] = defaultdict(float)
    subjects: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    for observation in observations:
        if observation.source != "mission-run" and not observation.validated:
            continue
        weight = 1.0 if observation.source == "mission-run" else AGENT_WEIGHT
        for term in set(observation.terms):
            if not admissible(term):
                continue
            missions[term] += weight
            for capability in set(observation.served) & capabilities:
                together[(term, capability)] += weight
                subjects[(term, capability)][observation.subject] += weight
    kept, pending = [], []
    for (term, capability), seen in sorted(together.items()):
        share = max(subjects[(term, capability)].values()) / seen
        learned = Learned(term, capability, int(seen), len(subjects[(term, capability)]), round(seen / missions[term], 3))
        meets = learned.missions >= MIN_MISSIONS and learned.subjects >= MIN_SUBJECTS and learned.confidence >= MIN_CONFIDENCE and share <= MAX_SUBJECT_SHARE
        (kept if meets else pending).append(learned)
    return kept, pending
