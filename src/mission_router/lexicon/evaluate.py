"""Evaluates the candidate formula before anything routes with it.

Three checks: synthetic intakes with a known answer (seeded, so runs repeat exactly), structural properties the formula
must never violate, and the gold set of real past missions paired with the capabilities or tools the owner approves.
Only the gold set can approve the formula for routing. Synthetic accuracy measures the lexicon and the rules on intakes
built from the taxonomy itself, so it overstates real-world accuracy; the held-out paraphrases are the closest it gets.
"""
from __future__ import annotations

import json
import random
import time
from collections import Counter
from dataclasses import dataclass, replace
from datetime import date, timedelta
from pathlib import Path

from .build import CAPABILITIES_PATH, DATA, GOLD_PATH, PROFILES_PATH, load_actions, load_capabilities, load_doctrine, load_registry, read_lexicon
from .formula import FEATURES, ROUTING_ROLES, WEIGHTS, Intake, Router, aligned, plan
from .text import STOP_WORDS, tokenize

HELDOUT_PATH = DATA / "eval" / "heldout-paraphrases.json"
RESULTS_PATH = DATA / "eval" / "synthetic-results.json"
REPORT_PATH = DATA / "eval" / "formula-report.md"
TODAY = date(2026, 9, 27)
NOISE = ("attachment", "keyword", "negated", "but", "but_not")

ORGANIZATIONS = ["Northwind Labs", "Cedar Trial", "Lumen Books", "Orchard Pantry", "Prairie Grid", "Keel Freight", "Red Soil Co",
                 "Clearwater Basin", "Northbridge Studio", "Relay Telecom", "Harbor Clinic", "Summit Mutual", "Harbor Ledger",
                 "Beacon News Group", "Atlas Filing Services", "Crimson Court Partners", "Signal Point Media"]
PEOPLE = ["Jordan Hale", "Casey Nguyen", "Morgan Ellis", "Riley Okafor"]
OPENERS = ["Look into {e}.", "Assess {e}.", "Investigate {e} for the board.", "We need a picture of {e}.", "Review everything relevant to {e}."]
ASKS = ["I need {t}.", "Find {t}.", "Check {t}.", "Focus on {t}.", "We want to know {t}.", "Map {t}."]
# How owners phrase an action: imperative, polite, delegated, continuing, and the doctrinal requirement forms.
ACTION_ASKS = ["{Verb} {t}.", "Please {verb} {t}.", "We need you to {verb} {t}.", "Also {verb} {t}.", "Keep {verbing} {t}."]
DOCTRINE_ASKS = ["PIR 1: {t}?", "EEI: {t}.", "Answer PIR 2 on {t}.", "Collection requirement: {t}."]
NEGATIONS = ["Do not use {t}.", "Skip {t}.", "Exclude {t}.", "No need for {t}."]
# Mission-order structure that frames a request but asks for no tool (FM 5-0 order format).
ORDER_FILLER = [
    "Situation: see the attached brief.",
    "Mission: support the planning cell.",
    "Commander's intent: an informed decision by Friday.",
    "Execution: phase one begins on order.",
    "Coordinating instructions: report through the normal chain.",
    "End state: the commander understands the problem.",
    "Specified and implied tasks are in the annex.",
]
# Everyday tasking language with the common words that most often mislead a keyword router.
FILLER = [
    "The project team needs this before the board meeting on Friday.",
    "Our account lead says the risk committee will review the findings.",
    "Keep it short; the client wants the main points and the overall picture.",
    "Please include the people involved and their roles.",
    "This is part of a larger program review for the state office.",
    "Flag anything that changes the schedule or the budget.",
    "The design group will turn this into slides later.",
    "Treat everything as sensitive and stick to public information.",
    "We care about the market impact and the reputation of the company.",
    "Background: the team met the partner last month to discuss the plan.",
]
COLLECTION_FOCUS = ["News", "Social Media", "Government", "Corporate", "Academic", "Dark Web", "Documents", "Images"]


@dataclass(frozen=True)
class Condition:
    name: str
    explicit: float = 0.5
    paraphrase: float = 0.3
    noise: float = 1.0
    filler: float = 0.6


CONDITIONS = (
    Condition("realistic"),
    Condition("clean", noise=0.0, filler=0.0),
    Condition("noisy", noise=2.0, filler=1.0),
    Condition("vague wording", explicit=0.2, paraphrase=0.3),
    Condition("held-out paraphrases only", explicit=0.0, paraphrase=0.9),
)


def load_heldout(path: Path = HELDOUT_PATH) -> dict[str, list[str]]:
    return json.loads(path.read_text())["paraphrases"]


def slug(text: str) -> str:
    return text.lower().replace(" ", "-")


def gerund(verb: str) -> str:
    return f"{verb[:-1]}ing" if verb.endswith("e") and not verb.endswith("ee") else f"{verb}ing"


class Generator:
    """Synthetic intakes with a known right answer, shaped like TraceGrid missions."""

    def __init__(self, capabilities: list[dict], heldout: dict[str, list[str]], registry: dict, actions: dict | None = None,
                 doctrine: list[dict] | None = None, today: date = TODAY):
        self.ids = [capability["id"] for capability in capabilities]
        self.seeds = {capability["id"]: capability["seeds"] for capability in capabilities}
        self.hosts = {capability["id"]: capability.get("hosts", []) for capability in capabilities}
        self.domain = {capability["id"]: capability["domain"] for capability in capabilities}
        self.heldout = heldout
        self.focus = {domain["id"]: domain["focus"] for domain in registry["domains"]}
        self.sources = {domain["id"]: domain["sources"] for domain in registry["domains"]}
        self.feature_of = {capability: feature for feature, capability in FEATURES.items()}
        self.verbs = sorted(verb for spec in (actions or {"classes": {}})["classes"].values()
                            if spec["role"] in ROUTING_ROLES | {"analyze"} and not spec.get("implies") and not spec.get("default")
                            for verb in spec["verbs"] if " " not in verb)
        self.platform_media = {platform: set(media) for platform, media in json.loads((DATA / "facets.json").read_text())["platformMedia"].items()}
        self.doctrinal: dict[str, list[str]] = {}
        for item in doctrine or []:
            for capability, weight in item["capabilities"].items():
                if weight >= 3.0:
                    self.doctrinal.setdefault(capability, []).append(item["term"])
        self.today = today

    @classmethod
    def load(cls) -> "Generator":
        return cls(json.loads(CAPABILITIES_PATH.read_text())["capabilities"], load_heldout(), load_registry(), load_actions(), load_doctrine())

    def ask(self, rng: random.Random, term: str) -> str:
        roll = rng.random()
        if self.verbs and roll < 0.5:
            verb = rng.choice(self.verbs)
            template = rng.choice(ACTION_ASKS)
            return template.format(Verb=verb.capitalize(), verb=verb, verbing=gerund(verb), t=term)
        if roll < 0.6:
            return rng.choice(DOCTRINE_ASKS).format(t=term)
        return rng.choice(ASKS).format(t=term)

    def intake(self, rng: random.Random, condition: Condition) -> tuple[Intake, frozenset[str], dict[str, str]]:
        person = rng.random() < 0.25
        entity = rng.choice(PEOPLE if person else ORGANIZATIONS)
        first = rng.choice(self.ids)
        truth = [first] + ([rng.choice([capability for capability in self.ids if capability != first])] if rng.random() < 0.3 else [])
        parts = [rng.choice(OPENERS).format(e=entity)]
        cues: dict[str, str] = {}
        keywords: list[str] = []
        focus: set[str] = set()
        sources: set[str] = set()
        features: set[str] = set()
        deliverable = content_url = content_text = content_file = supporting = ""
        tags: dict[str, str] = {}
        for capability in truth:
            roll = rng.random()
            if roll < condition.explicit:
                term = rng.choice(self.doctrinal[capability]) if capability in self.doctrinal and rng.random() < 0.2 else rng.choice(self.seeds[capability])
                parts.append(self.ask(rng, term))
            elif roll < condition.explicit + condition.paraphrase:
                parts.append(self.ask(rng, rng.choice(self.heldout[capability])))
            if rng.random() < 0.45:
                cues["what"] = f"{entity} {rng.choice(self.seeds[capability]) if rng.random() < 0.6 else rng.choice(self.heldout[capability])}"
            if rng.random() < 0.35:
                keywords.append(rng.choice(self.seeds[capability]))
            if self.hosts[capability] and rng.random() < 0.25:
                content_url = f"https://{rng.choice(self.hosts[capability])}/{slug(entity)}"
                content_text = f"{entity} {rng.choice(self.seeds[capability])} record."
            domain = self.domain[capability]
            if self.focus[domain] and rng.random() < 0.8:
                focus.add(rng.choice(self.focus[domain]))
            if self.sources[domain] and rng.random() < 0.6:
                sources.update(rng.sample(self.sources[domain], k=min(2, len(self.sources[domain]))))
            if capability in self.feature_of and rng.random() < 0.5:
                features.add(self.feature_of[capability])
            if rng.random() < 0.15:
                deliverable = f"Covering the {rng.choice(self.seeds[capability])}"
        if rng.random() < condition.filler:
            parts.insert(rng.randrange(1, len(parts) + 1), rng.choice(FILLER))
        if rng.random() < 0.5 * condition.filler:
            parts.insert(0, rng.choice(ORDER_FILLER))
        others = [capability for capability in self.ids if capability not in truth]
        if rng.random() < 0.25 * condition.noise:
            stray = rng.choice(others)
            other = rng.choice([name for name in ORGANIZATIONS if name != entity])
            supporting = f"{other} {rng.choice(self.seeds[stray])} notice from last spring."
            tags["attachment"] = stray
        if rng.random() < 0.10 * condition.noise:
            stray = rng.choice(others)
            keywords.append(rng.choice(self.seeds[stray]))
            tags["keyword"] = stray
        if rng.random() < 0.15 * condition.noise:
            focus.add(rng.choice(COLLECTION_FOCUS))
        if rng.random() < 0.10 * condition.noise:
            stray = rng.choice(others)
            parts.append(rng.choice(NEGATIONS).format(t=rng.choice(self.seeds[stray])))
            tags["negated"] = stray
        if rng.random() < 0.08 * condition.noise:
            stray = rng.choice(others)
            parts.append(f"Not {rng.choice(self.seeds[stray])} but {rng.choice(self.seeds[first])}.")
            tags["but"] = stray
        if rng.random() < 0.08 * condition.noise:
            stray = rng.choice([capability for capability in others if capability not in tags.values()] or others)
            parts.append(f"I need {rng.choice(self.seeds[first])} but not {rng.choice(self.seeds[stray])}.")
            tags["but_not"] = stray
        if not focus:
            focus.add(rng.choice(COLLECTION_FOCUS))
        if "media.transcription" in truth:
            content_file = rng.choice(["", "", "interview.mp3", "briefing.mp4"])
        recent = "news.events" in truth and rng.random() < 0.5
        end = (self.today - timedelta(days=1)).isoformat() if recent else rng.choice(["", "", "2026-06-30"])
        intake = Intake(
            name=entity if rng.random() < 0.7 else "", description=" ".join(parts), cues=tuple(sorted(cues.items())),
            keywords=tuple(keywords[:5]), targets=((("person" if person else "organization"), entity),) if rng.random() < 0.7 else (),
            focus=tuple(sorted(focus)), sources=tuple(sorted(sources)), features=tuple(sorted(features)), deliverable=deliverable,
            content_url=content_url, content_file=content_file, content_text=content_text, supporting=supporting,
            translated="news.regional" in truth and rng.random() < 0.5, end=end,
        )
        return intake, frozenset(truth), tags


WHO = [("person", "{p}"), ("person", "Dr. {p}"), ("person", "Gen. {p}"), ("organization", "{o} Ltd"), ("organization", "{o} LLC"), ("organization", "{o} Group")]
MINIMAL_PEOPLE = ["Amina Yusuf", "Viktor Hale", "Rosa Delgado", "Omar Farouk", "Lena Park", "Tomas Reyes"]
MINIMAL_ORGS = ["Horizon Logistics", "Blue Delta", "Kestrel Mining", "Northgate Shipping", "Arbor Health", "Sable Energy"]
WHERE = ["Nairobi", "Kenya", "Taiwan", "Ukraine", "Beirut", "Venezuela", "Texas", "the Sahel", "Manila", "Poland", "Somalia", "Ohio"]
WHEN = [("last week", "recent"), ("yesterday", "recent"), ("over the past 3 days", "recent"), ("since 2021", None), ("in 2019", "historical"),
        ("this morning", "recent"), ("between 2015 and 2018", "historical")]
WHY = ["for the board", "ahead of the negotiation", "to assess the threat", "before the site visit", "for a client meeting"]
SOURCE_PHRASES = [("social", "on social media"), ("local", "in local papers"), ("mainstream", "in mainstream media"), ("government", "in official statements")]
# Platform sub-context: the words name one platform, and collection must narrow to it.
PLATFORM_PHRASES = [("x", "in tweets"), ("x", "on Twitter"), ("instagram", "in Instagram reels"), ("tiktok", "on TikTok"), ("reddit", "on subreddits"),
                    ("telegram", "in Telegram channels"), ("youtube", "on YouTube"), ("facebook", "in Facebook groups")]
MEDIA_PHRASES = [("images", "photos"), ("video", "videos"), ("audio", "recordings")]
DELIVERABLE_PHRASES = [("Executive Brief", "as an exec brief"), ("Intelligence Estimate", "for a full intel report"), ("Executive Brief", "in a one-pager"),
                       ("Talking Points", "as talking points"), ("Situation Report", "as a sitrep")]
SHORTHAND = {"people": "ppl", "information": "info", "about": "abt", "government": "govt", "pictures": "pics", "videos": "vids", "please": "pls",
             "organization": "organisation", "defense": "defence", "analyze": "analyse", "through": "thru", "executive": "exec"}


def typo(rng: random.Random, word: str) -> str:
    position = rng.randrange(1, len(word) - 1)
    kind = rng.randrange(4)
    if kind == 0:
        return word[:position] + word[position + 1:]
    if kind == 1:
        return word[:position] + word[position + 1] + word[position] + word[position + 2:]
    if kind == 2:
        return word[:position] + rng.choice("abcdefghijklmnopqrstuvwxyz") + word[position + 1:]
    return word[:position] + rng.choice("abcdefghijklmnopqrstuvwxyz") + word[position:]


def minimal_intake(generator: "Generator", rng: random.Random, typos: float = 0.0) -> tuple[Intake, frozenset[str], dict]:
    """A mission that meets only the 3-of-5 W rule: one sentence or two, no other intake field, as people write it."""
    capability = rng.choice(generator.ids)
    what = rng.choice(generator.seeds[capability]) if rng.random() < 0.5 else rng.choice(generator.heldout[capability])
    truth: dict = {}
    parts = {"what": what}
    for part in rng.sample(["who", "where", "when", "why"], k=rng.randint(2, 4)):
        if part == "who":
            kind, pattern = rng.choice(WHO)
            parts["who"] = pattern.format(p=rng.choice(MINIMAL_PEOPLE), o=rng.choice(MINIMAL_ORGS))
            truth["kind"] = kind
        elif part == "where":
            place = rng.choice(WHERE)
            parts["where"] = f"in {place}"
            truth["place"] = place.replace("the ", "").title() if place.startswith("the ") else place
        elif part == "when":
            phrase, recency = rng.choice(WHEN)
            parts["when"] = phrase
            truth["recency"] = recency
        else:
            parts["why"] = rng.choice(WHY)
    roll = rng.random()
    if roll < 0.2:
        truth["source"], phrase = rng.choice(SOURCE_PHRASES)
        parts["what"] += f" {phrase}"
    elif roll < 0.4:
        truth["platform"], phrase = rng.choice(PLATFORM_PHRASES)
        parts["what"] += f" {phrase}"
    if rng.random() < 0.2:
        truth["media"], phrase = rng.choice(MEDIA_PHRASES)
        parts["what"] = f"{phrase} and {parts['what']}"
    ordered = [value for key in rng.sample(list(parts), k=len(parts)) for value in [parts[key]]]
    sentence = f"{rng.choice(['Need', 'Find', 'Get me', 'Looking for', 'Can you pull', 'I want'])} {' '.join(ordered)}"
    if rng.random() < 0.3:
        truth["deliverable"], phrase = rng.choice(DELIVERABLE_PHRASES)
        sentence += f" {phrase}"
    words = []
    for word in sentence.split():
        bare = word.lower()
        if typos and bare in SHORTHAND and rng.random() < 0.5:
            word = SHORTHAND[bare]
        elif typos and len(word) >= 6 and word.isalpha() and word.islower() and rng.random() < typos:
            word = typo(rng, word)
        words.append(word)
    # Naming a social platform or social media asks for collection there, unless the capability already is social.
    social = ("platform" in truth or truth.get("source") == "social") and generator.domain[capability] != "social-signals"
    return Intake(description=" ".join(words) + rng.choice([".", "?", ""])), frozenset({capability} | ({"social.research"} if social else set())), truth


def measure_minimal(variants: dict[str, tuple[Router, str | None]], generator: "Generator", runs: int, seed: int, typos: float) -> dict:
    """Worst case: capability routing and facet inference from a 3-of-5 W mission alone."""
    rng = random.Random(seed)
    totals = {name: Counter() for name in variants}
    for _ in range(runs):
        intake, truth, facets = minimal_intake(generator, rng, typos)
        for name, (router, _) in variants.items():
            decision = router.decide(intake)
            needed, record, inferred = decision.capabilities, totals[name], decision.inferred
            hit = len(needed & truth)
            record["exact"] += needed == truth
            record["recall"] += hit / len(truth)
            record["precision"] += hit / len(needed) if needed else 0.0
            record["empty"] += not needed
            if not inferred:
                continue
            social = set(generator.platform_media)
            narrowed = [source for source in inferred["sources"] if source in social]
            if "media" in facets and "platform" not in facets and facets.get("source") in (None, "social"):
                record["narrowing_total"] += 1
                record["narrowing_correct"] += bool(narrowed) and all(facets["media"] in generator.platform_media[source] for source in narrowed)
            for key, found in (("platform", inferred["platforms"] == [facets.get("platform")] and narrowed == [facets.get("platform")]),
                               ("kind", facets.get("kind") in inferred["entityKinds"]),
                               ("place", any(target["value"] == facets.get("place") for target in inferred["searchTargets"])),
                               ("recency", inferred["recency"] == facets.get("recency")), ("deliverable", inferred["deliverable"] == facets.get("deliverable")),
                               ("source", facets.get("source") in inferred["sourceTypes"]), ("media", facets.get("media") in inferred["media"])):
                if key in facets:
                    record[f"{key}_total"] += 1
                    record[f"{key}_correct"] += found
    return {name: {"exact": round(record["exact"] / runs, 4), "precision": round(record["precision"] / runs, 4), "recall": round(record["recall"] / runs, 4),
                   "no_capability": round(record["empty"] / runs, 4),
                   **{f"{key}_accuracy": round(record[f"{key}_correct"] / record[f"{key}_total"], 4)
                      for key in ("platform", "narrowing", "kind", "place", "recency", "deliverable", "source", "media") if record[f"{key}_total"]}}
            for name, record in totals.items()}


def _variants(today: date = TODAY) -> dict[str, tuple[Router, str | None]]:
    """Each variant's router and, where it shares evidence with another variant, that variant's name."""
    entries, version = read_lexicon()
    capabilities = load_capabilities()
    registry = load_registry()
    actions = load_actions()

    def router(**options) -> Router:
        return Router(entries, capabilities, registry, version, today=today, **options)

    return {
        "formula as configured": (router(actions=actions), None),
        "without the action layer": (router(), None),
        "without doctrinal terms": (Router([entry for entry in entries if entry.status != "doctrine"], capabilities, registry, version,
                                           today=today, actions=actions, doctrine=[]), None),
        "without facets or spelling tolerance": (router(actions=actions, facets=False, spelling=False), None),
        "mission wording only": (router(actions=actions, fields=("wording",)), "formula as configured"),
    }


def measure(variants: dict[str, tuple[Router, str | None]], generator: Generator, condition: Condition, runs: int, seed: int) -> dict:
    rng = random.Random(seed)
    totals = {name: Counter() for name in variants}
    injected = Counter()
    clean = 0
    for _ in range(runs):
        intake, truth, tags = generator.intake(rng, condition)
        injected.update(tags.keys())
        clean += not tags
        evidence: dict[str, dict] = {}
        for name, (router, shared) in variants.items():
            fields = evidence.get(shared) if shared else None
            if fields is None:
                fields = evidence[name] = router.field_evidence(intake)
            needed = router.decide(intake, fields).capabilities
            hit = len(needed & truth)
            precision = hit / len(needed) if needed else 0.0
            recall = hit / len(truth)
            record = totals[name]
            record["exact"] += needed == truth
            record["f1"] += 2 * precision * recall / (precision + recall) if hit else 0.0
            record["precision"] += precision
            record["recall"] += recall
            record["empty"] += not needed
            record["extra_clean"] += not tags and bool(needed - truth)
            for kind in NOISE:
                record[f"hijack_{kind}"] += kind in tags and tags[kind] in needed
    return {name: {"exact": round(record["exact"] / runs, 4), "f1": round(record["f1"] / runs, 4),
                   "precision": round(record["precision"] / runs, 4), "recall": round(record["recall"] / runs, 4),
                   "no_capability": round(record["empty"] / runs, 4), "false_positive_without_noise": round(record["extra_clean"] / max(clean, 1), 4),
                   **{f"hijacked_by_{kind}": round(record[f"hijack_{kind}"] / max(injected[kind], 1), 4) for kind in NOISE}}
            for name, record in totals.items()}


def properties(router: Router, generator: Generator, runs: int, seed: int = 5) -> dict[str, int]:
    """Violation counts for rules the formula must always keep."""
    rng = random.Random(seed)
    violations = Counter({"determinism": 0, "monotonic_toggles": 0, "unrelated_attachment_added": 0, "wording_exclusion_overridden": 0,
                          "ablation_raised_score": 0})
    base = Condition("properties")
    for _ in range(runs):
        intake, truth, _ = generator.intake(rng, base)
        decision = router.decide(intake)
        stray = rng.choice([capability for capability in generator.ids if capability not in truth])
        target = sorted(truth)[0]
        term = generator.seeds[stray][0]
        # Capitalization marks names and places, so determinism is checked with case kept; all-caps input is reported
        # separately as an agreement rate.
        shuffled = replace(intake, description=f"  {intake.description}  ", keywords=tuple(reversed(intake.keywords)), cues=tuple(reversed(intake.cues)))
        violations["determinism"] += router.decide(shuffled).capabilities != decision.capabilities
        violations["all_caps_disagreements"] += router.decide(replace(intake, description=intake.description.upper())).capabilities != decision.capabilities
        domain = generator.domain[target]
        toggled = replace(intake, focus=tuple(sorted(set(intake.focus) | set(generator.focus[domain][:1]))),
                          features=tuple(sorted(set(intake.features) | ({generator.feature_of[target]} if target in generator.feature_of else set()))))
        violations["monotonic_toggles"] += not decision.capabilities <= router.decide(toggled).capabilities
        attached = replace(intake, supporting=f"Zephyrine Quarry {term} bulletin.")
        wording_words = {word for word in tokenize(intake.wording()) if len(word) >= 4 and word not in STOP_WORDS}
        if not aligned(attached.supporting, wording_words):
            violations["unrelated_attachment_added"] += router.decide(attached).capabilities != decision.capabilities
        conflict = replace(intake, description=f"{intake.description} Do not use {term}.", keywords=(*intake.keywords, term))
        violations["wording_exclusion_overridden"] += stray in router.decide(conflict).capabilities
        # Search targets and cues are left out: they name the entities to mask, so removing them rightly changes scores.
        for name in ("keywords", "focus", "sources", "features", "content_text", "supporting", "deliverable"):
            empty = replace(intake, **{name: () if isinstance(getattr(intake, name), tuple) else ""})
            fewer = router.decide(empty).totals
            if any(fewer.get(capability, 0.0) > value + 1e-9 for capability, value in decision.totals.items()):
                violations["ablation_raised_score"] += 1
                break
    return dict(violations)


def run_synthetic(runs: int = 5000, seed: int = 11, write: bool = True) -> dict:
    started = time.time()
    generator = Generator.load()
    variants = _variants()
    configured = variants["formula as configured"][0]
    report = {"lexicon": configured.version, "runs_per_condition": runs, "seed": seed, "today": TODAY.isoformat(),
              "weights": WEIGHTS, "conditions": {condition.name: measure(variants, generator, condition, runs, seed) for condition in CONDITIONS}}
    minimal = {name: variant for name, variant in variants.items() if name != "mission wording only"}
    report["worst_case"] = {"3 of 5 W's only": measure_minimal(minimal, generator, runs, seed, 0.0),
                            "3 of 5 W's only, with typos and shorthand": measure_minimal(minimal, generator, runs, seed, 0.15)}
    report["properties"] = properties(configured, generator, max(500, runs // 5))
    report["seconds"] = round(time.time() - started, 1)
    if write:
        RESULTS_PATH.write_text(json.dumps(report, indent=1) + "\n")
        write_formula_report(report)
    return report


def learning_gate(runs: int = 1000, seed: int = 11, tolerance: float = 0.005, write: bool = False) -> dict:
    """The shadow check a learned standard must pass before it routes. The candidate (the built lexicon's learned terms,
    within the cap) may not score below the last validated standard or the lexicon without learned terms on realistic,
    held-out or worst-case missions, and may break no structural property. With ``write``, a candidate that passes while
    the safeguards hold becomes the last validated standard; otherwise the last validated standard stays in force."""
    from .learning import OBSERVED_CAP, last_validated, policy_standard, promote, standard
    entries, version = read_lexicon()
    capabilities, registry, actions = load_capabilities(), load_registry(), load_actions()
    generator = Generator.load()
    candidate = standard([(entry.term, entry.capability, entry.weight) for entry in entries if entry.status == "observed" and entry.weight <= OBSERVED_CAP], version)
    recorded = last_validated()

    def router(learned: dict) -> Router:
        return Router(entries, capabilities, registry, version, today=TODAY, actions=actions, standard=learned)

    variants = {"candidate": (router(candidate), None), "last validated": (router(recorded), None), "without learned terms": (router({}), None)}
    scores = {condition.name: measure(variants, generator, condition, runs, seed) for condition in (CONDITIONS[0], CONDITIONS[-1])}
    scores["worst case"] = measure_minimal(variants, generator, runs, seed, 0.15)
    drops = {name: round(max(result["last validated"]["exact"], result["without learned terms"]["exact"]) - result["candidate"]["exact"], 4)
             for name, result in scores.items()}
    violations = {name: count for name, count in properties(variants["candidate"][0], generator, max(200, runs // 5)).items()
                  if count and name != "all_caps_disagreements"}
    state, problems = policy_standard()
    passed = all(drop <= tolerance for drop in drops.values()) and not violations and state != "frozen"
    result = {"passed": passed, "lexicon": version, "safeguards": state, "learned_terms": len(candidate["terms"]), "exact_drop": drops,
              "property_violations": violations, **({"safeguard_problems": problems} if problems else {})}
    result["last_validated"] = promote(candidate)["at"] if passed and write else recorded.get("at")
    if not passed:
        result["kept"] = "the last validated standard" if recorded else "no learned terms: there is no validated standard yet"
    return result


def write_formula_report(report: dict, path: Path = REPORT_PATH) -> None:
    lines = [
        "# Formula evaluation", "",
        f"Anchored full-intake formula (F2e, threshold 2.5) on lexicon `{report['lexicon']}`: {report['runs_per_condition']:,} synthetic "
        f"intakes per condition, seed {report['seed']}. Synthetic intakes are built from the taxonomy, so these numbers measure the lexicon "
        "and the rules, not real-world fit. Only the gold set of real past missions can approve the formula for routing.", "",
    ]
    columns = ["exact", "f1", "precision", "recall", "no_capability", "false_positive_without_noise", *[f"hijacked_by_{kind}" for kind in NOISE]]
    for condition, variants in report["conditions"].items():
        lines += [f"## {condition}", "", "| Variant | " + " | ".join(column.replace("_", " ") for column in columns) + " |",
                  "| --- |" + " --- |" * len(columns)]
        for name, metrics in variants.items():
            lines.append(f"| {name} | " + " | ".join(f"{metrics[column]:.1%}" for column in columns) + " |")
        lines.append("")
    for condition, variants in report.get("worst_case", {}).items():
        columns = sorted({column for metrics in variants.values() for column in metrics}, key=lambda column: (not column.startswith(("exact", "precision", "recall", "no_")), column))
        lines += [f"## Worst case: {condition}", "", "The mission description is the only input: no focus, sources, features, targets, keywords, cues, dates or deliverable. "
                  "Facet accuracy measures what the router infers for the intake.", "",
                  "| Variant | " + " | ".join(column.replace("_", " ") for column in columns) + " |", "| --- |" + " --- |" * len(columns)]
        for name, metrics in variants.items():
            lines.append(f"| {name} | " + " | ".join(f"{metrics[column]:.1%}" if column in metrics else "n/a" for column in columns) + " |")
        lines.append("")
    lines += ["## Properties", "", "Violations in structural checks (each should be 0):", "",
              *[f"- {name.replace('_', ' ')}: {count}" for name, count in report["properties"].items()], ""]
    path.write_text("\n".join(lines))


def _tool_capabilities(tools: list[str], profiles: dict[str, dict]) -> set[str]:
    """An approved tool stands for the capabilities it profiles to; an approved provider for its primary capabilities."""
    found: set[str] = set()
    for item in tools:
        server, _, tool = item.partition("/")
        if server not in profiles:
            raise ValueError(f"Unknown provider {server!r} in the gold set.")
        if tool:
            if tool not in profiles[server]["tools"]:
                raise ValueError(f"Unknown or unrouted tool {item!r} in the gold set.")
            found |= set(profiles[server]["tools"][tool])
        else:
            found |= set(profiles[server]["primary"] or profiles[server]["capabilities"])
    return found


def evaluate_gold(path: Path = GOLD_PATH, router: Router | None = None) -> dict:
    """Accuracy on real past missions. Each JSONL line holds ``id``, ``intake`` (the mission as TraceGrid stores it) and the
    owner's answer as ``expected`` (capability ids) and/or ``tools`` ("server" or "server/tool"). Lines whose answer is
    still null are skipped."""
    router = router or Router.load()
    capabilities = load_capabilities()
    known = {capability.id for capability in capabilities}
    profiles = json.loads(PROFILES_PATH.read_text())["servers"]
    totals = Counter()
    missed: Counter[str] = Counter()
    extra: Counter[str] = Counter()
    mismatches = []
    for number, line in enumerate(path.read_text().splitlines(), start=1):
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("expected") is None and row.get("tools") is None:
            totals["unlabelled"] += 1
            continue
        expected = set(row.get("expected") or ()) | _tool_capabilities(row.get("tools") or [], profiles)
        unknown = expected - known
        if unknown:
            raise ValueError(f"Line {number} names unknown capabilities: {', '.join(sorted(unknown))}.")
        decided = router.decide(Intake.from_mission(row["intake"])).capabilities
        hit = len(decided & expected)
        precision = hit / len(decided) if decided else float(not expected)
        recall = hit / len(expected) if expected else float(not decided)
        totals["missions"] += 1
        totals["exact"] += decided == expected
        totals["precision"] += precision
        totals["recall"] += recall
        totals["f1"] += 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        missed.update(expected - decided)
        extra.update(decided - expected)
        if decided != expected and len(mismatches) < 25:
            mismatches.append({"id": row.get("id", number), "expected": sorted(expected), "decided": sorted(decided)})
    count = max(totals["missions"], 1)
    return {"version": router.version, "missions": totals["missions"], "unlabelled": totals["unlabelled"],
            "exact": totals["exact"] / count, "precision": totals["precision"] / count, "recall": totals["recall"] / count,
            "f1": totals["f1"] / count, "missed": dict(missed.most_common(15)), "extra": dict(extra.most_common(15)), "mismatches": mismatches}


def read_missions(path: Path) -> list[dict]:
    text = path.read_text()
    if path.suffix == ".jsonl":
        return [json.loads(line) for line in text.splitlines() if line.strip()]
    data = json.loads(text)
    return data["missions"] if isinstance(data, dict) else data


def write_template(missions_path: Path, out_path: Path = GOLD_PATH) -> int:
    """Gold-set lines for past missions with the answers left null. The router's own proposals are left out so the
    owner's answers stay independent of it."""
    if out_path.exists():
        raise FileExistsError(f"{out_path} already exists; merge new missions into it by hand so no answers are lost.")
    missions = read_missions(missions_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w") as handle:
        for index, mission in enumerate(missions, start=1):
            identifier = mission.get("id") or mission.get("missionId") or f"mission-{index}"
            handle.write(json.dumps({"id": identifier, "intake": mission, "expected": None, "tools": None}) + "\n")
    return len(missions)


def explain(mission: dict, router: Router | None = None, tools_per_capability: int = 8) -> dict:
    """One mission's decision, with the agents and current tools each needed capability correlates to."""
    router = router or Router.load()
    return plan(router.decide(Intake.from_mission(mission)), tools_per_capability=tools_per_capability)
