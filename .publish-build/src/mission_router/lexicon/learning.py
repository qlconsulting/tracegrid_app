"""How GRIDLOCK learns from mission runs without giving up its anti-hallucination rules.

Each finished mission can append an observation to an append-only ledger: the words its intake used that the lexicon
did not know, and the capabilities that actually served the mission (those the owner approved or whose agents returned
accepted evidence). Every build recomputes, deterministically, how consistently each new word goes with each
capability. A word that meets every bar joins the built lexicon as an ``observed`` term, rated like any other, but
capped below the trigger threshold: it can support a decision and never make one alone. The same pairs go to the review
sheet, and once two people rate them their ratings decide, as for every term.

Nothing learned routes until it qualifies. The shadow check (``learn-check``) tests the built lexicon's learned terms and,
only if they pass while the safeguards hold, records them as the last validated standard; the router serves learned terms
from that standard alone. A newly surfaced word or safeguard that fails its check therefore changes nothing: GRIDLOCK
keeps the last validated standard, and a validated word whose support later dips keeps its validated rating, flagged
for review, until people decide.
"""
from __future__ import annotations

import base64
import functools
import gzip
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
VALIDATED_PATH = LEDGER_PATH.parent / "validated.json"
# Netlify's CONTEXT for the live site. Deploy previews, branch deploys and local development are other contexts.
LIVE_CONTEXT = "production"


def enforced() -> dict:
    """The learning thresholds this code enforces, keyed as the policy names them."""
    return {name: globals()[constant] for name, constant in POLICY_THRESHOLDS.items()}


def beyond_limits(thresholds: dict) -> list[str]:
    """The policy's "never" rules as limits no threshold may cross, even when the policy and the code agree on it: a learned
    term never decides a capability alone, one account never supplies most of a word's support, and agent output never
    counts more than half."""
    from .formula import TERM_SCALE, THRESHOLD
    checks = {"observedCap": (thresholds["observedCap"] * TERM_SCALE < THRESHOLD, "would let a learned term decide a capability alone"),
              "minSubjects": (thresholds["minSubjects"] >= 2, "would let one account teach a word"),
              "maxSubjectShare": (thresholds["maxSubjectShare"] <= 0.5, "would let one account supply most of a word's support"),
              "agentWeight": (thresholds["agentWeight"] <= 0.5, "would count agent output at more than half weight")}
    return [f"{name} {thresholds[name]} {reason}." for name, (within, reason) in checks.items() if not within]


def _mismatches(thresholds: dict) -> list[str]:
    return [f"{name} is {value} in code but {thresholds.get(name)} in the policy." for name, value in enforced().items() if thresholds.get(name) != value]


def last_validated(path: Path | None = None) -> dict:
    """The last standard that passed the shadow check: the thresholds it was learned under and its learned terms."""
    path = path or VALIDATED_PATH
    return json.loads(path.read_text()) if path.exists() else {}


def policy_standard(path: Path | None = None, validated: Path | None = None) -> tuple[str, list[str]]:
    """The quick safeguard review every build performs, and the standard it leaves in force, with the problems it found.

    ``current``: the policy matches the thresholds this code enforces, and they stay within the policy's limits.
    ``last validated``: a policy change failed review and is not adopted. The code still enforces the thresholds of the
    last validated standard, so learning continues under them.
    ``frozen``: the code's thresholds match neither the policy nor the last validated standard, or cross a limit. Nothing
    new is learned, and GRIDLOCK keeps serving the last validated standard's terms as they were validated."""
    path = path or POLICY_PATH
    limits = beyond_limits(enforced())
    problems = limits + ([f"The word and methodology policy is missing ({path.name})."] if not path.exists()
                         else _mismatches(json.loads(path.read_text()).get("thresholds", {})))
    if not problems:
        return "current", []
    snapshot = last_validated(validated).get("policy")
    return ("last validated", problems) if snapshot and not limits and not _mismatches(snapshot) else ("frozen", problems)


def standard(terms: list[tuple[str, str, float]], version: str) -> dict:
    """A learned standard as the shadow check tests it and promotion records it: the thresholds it was learned under and
    each learned term with its rating."""
    return {"lexicon": version, "policy": enforced(),
            "terms": [{"term": term, "capability": capability, "rating": rating} for term, capability, rating in sorted(terms)]}


def promote(candidate: dict, path: Path | None = None) -> dict:
    """Record a candidate that passed the shadow check as the last validated standard. A candidate with the same terms and
    thresholds as the recorded standard leaves the record, and its date, unchanged."""
    path = path or VALIDATED_PATH
    recorded = last_validated(path)
    if recorded and (recorded["policy"], recorded["terms"]) == (candidate["policy"], candidate["terms"]):
        return recorded
    record = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **candidate}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(record, indent=1) + "\n")
    return record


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
    context: str = LIVE_CONTEXT


# English words (lowercase dictionary entries; see english-words.NOTICE). Only these are ever recorded, so a personal
# name, a handle or a place outside the gazetteer typed in lowercase never reaches the ledger.
WORDS_PATH = Path(__file__).with_name("english-words.txt.gz.base64")
WORDS_MANIFEST_PATH = Path(__file__).resolve().parents[3] / "data" / "research-archives.json"
SUFFIXES = (("ies", "y"), ("ied", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ed", "e"), ("d", ""), ("ing", ""), ("ing", "e"),
            ("ers", ""), ("er", ""), ("ly", ""))
# Whole whitespace tokens that are never words: @handles, #hashtags, links, domains and paths (x.com/amaserwaa), emails.
NOT_A_WORD = re.compile(r"^[@#]|[@/\\]|://|^www\.|[a-z0-9]\.[a-z]{2,}|\d", re.IGNORECASE)


@functools.lru_cache(maxsize=1)
def english_words() -> frozenset[str]:
    # Read the tracked ASCII representation directly: no Node install or restored binary is required.
    manifest = json.loads(WORDS_MANIFEST_PATH.read_text(encoding="utf-8"))
    entries = [entry for entry in manifest["files"] if entry["path"] == "src/mission_router/lexicon/english-words.txt.gz"]
    if manifest.get("version") != 1 or len(entries) != 1 or entries[0].get("compression") != "none":
        raise ValueError("Invalid English dictionary archive manifest.")
    entry = entries[0]
    encoded = WORDS_PATH.read_bytes()
    if hashlib.sha256(encoded).hexdigest() != entry["archiveSha256"]:
        raise ValueError("English dictionary archive integrity check failed.")
    original = base64.b64decode(encoded.strip(), validate=True)
    if len(original) != entry["bytes"] or hashlib.sha256(original).hexdigest() != entry["sha256"]:
        raise ValueError("English dictionary integrity check failed.")
    return frozenset(gzip.decompress(original).decode("utf-8").split())


def english(word: str) -> bool:
    """A dictionary word, or a regular inflection of one ("layoffs", "mapped", "selling")."""
    words = english_words()
    if word in words:
        return True
    for suffix, replacement in SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            base = word[: -len(suffix)] + replacement
            if base in words or (base[-1:] == base[-2:-1] and base[:-1] in words):
                return True
    return False


def shareable(text: str) -> list[str]:
    """The owner's words in runs that a learned pair may span. A run breaks at the end of a sentence and wherever a token
    was left out: a handle, hashtag, link, domain, email or number, and a capitalized word inside a sentence (a name or
    place; acronyms in capitals stay)."""
    runs: list[list[str]] = [[]]
    start = True
    for raw in text.split():
        core = raw.strip("\"'()[]{}<>.,;:!?")
        proper = core[:1].isupper() and not core.isupper() and not start
        if core and (NOT_A_WORD.search(core) or proper):
            runs.append([])
        else:
            runs[-1].append(raw)
        start = raw[-1:] in ".!?:;"
        if start:
            runs.append([])
    return [" ".join(run) for run in runs if run]


def unknown_terms(text: str, known: frozenset[str], excluded: frozenset[str] = frozenset()) -> tuple[str, ...]:
    """English words and word pairs the lexicon does not know, keyed singular, in first-seen order. ``excluded`` holds the
    mission's own names and places, which describe this mission rather than the language owners use. Handles, hashtags,
    links, numbers, capitalized names and any word that is not an English word are never recorded."""
    fresh: list[str] = []
    pairs: list[str] = []
    for run in shareable(text):
        words = [singular(word) for word in tokenize(run)]
        new = [word.isalpha() and len(word) >= 3 and word not in known and word not in STOP_WORDS and admissible(word, excluded) and english(word)
               for word in words]
        fresh += [word for word, is_new in zip(words, new) if is_new]
        pairs += [f"{first} {second}" for (first, first_new), (second, second_new) in zip(zip(words, new), zip(words[1:], new[1:]))
                  if (first_new or second_new) and first not in STOP_WORDS and second not in STOP_WORDS and admissible(f"{first} {second}", excluded)
                  and all(word in known or english(word) for word in (first, second))]
    return tuple(dict.fromkeys(fresh + pairs))


def observe(mission_id: str, subject: str, text: str, served: list[str], known: frozenset[str], source: str = "mission-run",
            at: datetime | None = None, path: Path = LEDGER_PATH, excluded: frozenset[str] = frozenset(), validated: bool = True,
            *, context: str) -> Observation:
    """Append one live mission's observation. Only missions run in production are recorded: previews, branch deploys and
    local development never teach GRIDLOCK. The subject is stored only as a one-way hash."""
    if context != LIVE_CONTEXT:
        raise ValueError(f"Only live production missions teach GRIDLOCK; this mission ran in {context or 'an unknown context'}.")
    record = Observation(mission=mission_id, subject=hashlib.sha256(subject.encode()).hexdigest()[:16],
                         at=(at or datetime.now(timezone.utc)).isoformat(timespec="seconds"), terms=unknown_terms(text, known, excluded),
                         served=tuple(sorted(set(served))), source=source, validated=validated, context=context)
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
                        row.get("validated", True), row.get("context", "")) for row in latest.values()]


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
        if observation.context != LIVE_CONTEXT or observation.source != "mission-run" and not observation.validated:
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
