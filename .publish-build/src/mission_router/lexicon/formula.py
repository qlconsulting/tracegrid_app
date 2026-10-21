"""The anchored full-intake routing formula (F2e) under test. It is not wired into routing: that waits until the gold
set of real past missions passes its gate (see ``evaluate``).

The formula decides capabilities from words alone and never reads a tool name, so tools can come and go without
changing a decision. ``plan`` then correlates each needed capability with the agents whose clusters serve it and with
whichever tools currently profile to it.

Every intake field is evidence, weighted by how directly the owner stated it. The mission wording anchors the decision:
its negations exclude a capability, and free text (source content, supporting material, the mission name) counts only
when it shares a word with the wording. A capability is needed when

    score + 0.25 * min(corroboration, 4) >= 2.5

where the score sums field weight times evidence over the fields that name the capability, and corroboration sums the
other fields' evidence for the capability's domain, so no field corroborates itself. Names of the mission's own people,
organizations and places are masked first, so "Lumen Books" never asks for a book catalog. Terms learned from mission
runs together add at most 2.4, and a capability only they support is never needed.

Actions work like VADER's boosters. An action verb in the imperative ("Pull the filings", "please monitor", "to
translate") boosts the capability terms in the words after it by VADER's increment; an unambiguous verb names its
capability outright ("transcribe"); and an object-driven verb with no capability term after it adds a weak default,
once per capability however many such verbs there are. A tactical task given as a command, in any inflection
("Assault the compound", "Interdicting smuggling"), keeps the capability terms in its object, up to the end of the
clause, from routing, and the task verb itself never routes. A doctrinal term that routes nothing ("target
validation", "rules of engagement", "search and rescue") claims its words, including a request verb inside it
("WARNING ORDER"), and a verb whose object it is adds no default. A sentence that uses order structure (OPORD, phase
line, commander's intent) is a military order: generated calibration vocabulary does not route inside it.

A negation excludes a capability unless the wording asks for that capability again in the same sentence ("Pull the
10-K but not the 10-Q") or in a later one; the latest instruction about a capability wins, so a later retraction
("Change of plan: drop the dockets") removes what an earlier message asked for. Negated identifiers and hosts add
nothing, and an address the deliverable is sent to is not a research target.
"""
from __future__ import annotations

import json
import re
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta

from .build import GENERIC, GENERIC_VERBS, MODIFIERS, PLUMBING, PROFILES_PATH, Capability, LexiconEntry, load_actions, load_capabilities, load_doctrine, load_registry, read_lexicon
from .facets import FacetReader, Facets
from .identifiers import identifier_hits, identifier_spans
from .learning import OBSERVED_CAP, last_validated
from .text import B_INCR, CLAUSE_VERBS, NEGATE, NEGATION_STOPS, STOP_WORDS, analyze, correction, singular, stem_matches, tokenize, verb_forms

THRESHOLD = 2.5
CORROBORATION = 0.25
CORROBORATION_CAP = 4.0
# Lexicon ratings run 0-4. A term rated 4 (it alone identifies the capability) carries the 3.0 the formula was tested
# with, so a seed in the wording triggers alone while the same seed as a lone keyword (0.7 x 3.0) needs corroboration.
TERM_SCALE = 0.75
# Learned terms together add at most what one learned term at the cap adds in the wording (3.2 x 0.75 = 2.4), after every
# degree, contrast and action factor, and a capability only they support is never needed: they support a decision and
# never make one alone.
LEARNED_LIMIT = OBSERVED_CAP * TERM_SCALE
# A negated term excludes its capability when a person rated it (curated, doctrinal or reviewed) or it could trigger
# the capability alone.
EXCLUDE_WEIGHT = THRESHOLD
ACTION_BOOST = 1 + B_INCR
# "inferred" is the scope the facet reader draws from the owner's words (sources, media, entity kind, place, time); it
# weighs the same as the intake toggles it stands in for when the owner leaves them empty.
WEIGHTS = {"wording": 1.0, "cues": 0.7, "keywords": 0.7, "features": 0.6, "focus": 0.5, "sources": 0.5, "targets": 0.5,
           "inferred": 0.5, "locality": 0.4, "content_type": 0.4, "deliverable": 0.4, "content_text": 0.3, "supporting": 0.3,
           "name": 0.3, "dates": 0.2}
FREE_TEXT = frozenset({"content_text", "supporting", "name"})
IDENTIFIER_EVIDENCE = 5.0
HOST_EVIDENCE = 4.0
TOGGLE_EVIDENCE = 4.0
SIGNAL_EVIDENCE = 2.0
LOCALITY_EVIDENCE = 2.0
RECENCY_EVIDENCE = 2.0
RECENT_DAYS = 7
# Opt-in analytical outputs only. The default-on outputs (evidence, validation, risk, recommendations) say nothing about
# what the owner chose, and bias, polarization, temporal, map and attribution need no MCP capability.
FEATURES = {"discovery": "web.search", "reliability": "integrity.source_credibility", "regional": "news.regional",
            "signals": "social.research", "visual": "media.render"}
MEDIA_SUFFIXES = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".opus", ".mp4", ".mov", ".webm", ".mkv", ".avi")
MEDIA_CAPABILITY = "media.transcription"
# A recording attached as the source can only be read through transcription, so it triggers transcription alone.
RECORDING_EVIDENCE = THRESHOLD / WEIGHTS["content_type"]
LOCALITY_CAPABILITY = "news.regional"
RECENCY_CAPABILITY = "news.events"
PERSON_DOMAIN = "people-osint"
ENTITY_KINDS = frozenset({"person", "organization", "place"})
ROUTING_ROLES = frozenset({"discover", "collect", "transform", "monitor", "validate", "produce", "engage"})
MASK = " \u25e6 "
# A blocking tactical task that can also be a noun keeps capability terms out of its object only when one of these follows
# ("Assault the compound"), so "Assault rates rose" still reads as a noun; the object ends at a clause word.
OBJECT_MARKERS = frozenset("""the a an all any enemy hostile opposing adversary objective obj key that this these those its their each every both
remaining suspected known on from at in along against into through across toward towards north south east west""".split())
CLAUSE_WORDS = frozenset("and then but while also before after so or plus until once to".split())
HOST = re.compile(r"(?i)(?<![\w@.-])(?:https?://)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?![\w-])")
# Doctrine classes whose route-nothing terms mark a sentence as a military order (order structure, tactical tasks and
# control measures, targeting steps, planning frameworks). Requirement containers (PIR, EEI) frame real asks instead.
ORDER_CLASSES = frozenset({"structure", "maneuver", "targeting", "geography", "framework"})
# Tactical tasks the doctrine review left ambiguous on purpose ("cover the summit", "screen the applicants").
AMBIGUOUS_TASKS = frozenset({"cover", "screen"})
# A deliverable's address: the verbs that send it, and the words that put an address in the owner's own hands.
DELIVERY_VERBS = frozenset("send sent email e-mail mail forward deliver share submit return copy reply post upload notify route "
                           "circulate distribute report".split())
COMMAND_CUES = frozenset({"please", "pls", "and", "then", "also", "kindly", "just"})


@dataclass(frozen=True)
class Intake:
    """The routing-relevant fields of a TraceGrid mission intake."""

    name: str = ""
    description: str = ""
    draft: str = ""
    messages: tuple[str, ...] = ()
    cues: tuple[tuple[str, str], ...] = ()
    keywords: tuple[str, ...] = ()
    targets: tuple[tuple[str, str], ...] = ()
    focus: tuple[str, ...] = ()
    sources: tuple[str, ...] = ()
    features: tuple[str, ...] = ()
    deliverable: str = ""
    content_url: str = ""
    content_file: str = ""
    content_mime: str = ""
    content_text: str = ""
    supporting: str = ""
    translated: bool = False
    start: str = ""
    end: str = ""

    def wording(self) -> str:
        """The owner's own words: the description, the intake draft and the owner's chat messages."""
        return " . ".join(part for part in (self.description, self.draft, *self.messages) if part)

    @classmethod
    def from_mission(cls, mission: dict) -> "Intake":
        """A mission as TraceGrid stores it (``missionSchema`` with its ``intake`` settings)."""
        intake = mission.get("intake") or {}
        details = intake.get("details") or {}
        descriptors = (intake.get("qualification") or {}).get("descriptors") or {}
        cues = []
        for key in ("who", "what", "when", "where", "why"):
            value = details.get(key) or ((descriptors.get(key) or {}).get("value") if isinstance(descriptors.get(key), dict) else "")
            if value:
                cues.append((key, value))
        scope = mission.get("sourceScope") or {}
        source = mission.get("contentSource") or {}
        output = mission.get("outputLanguage") or {}
        return cls(
            name=mission.get("name") or "", description=mission.get("description") or "", draft=intake.get("draft") or "",
            messages=tuple(message["content"] for message in intake.get("messages") or () if message.get("role") == "user"),
            cues=tuple(cues), keywords=tuple(mission.get("keywords") or ()),
            targets=tuple((target["kind"], target["value"]) for target in mission.get("searchTargets") or ()),
            focus=tuple(mission.get("focus") or ()),
            sources=tuple(scope.get("sources") or ()) if scope.get("mode") == "selected" else (),
            features=tuple(sorted(key for key, value in (mission.get("features") or {}).items() if value)),
            deliverable=(mission.get("expectedDeliverable") or {}).get("specifics") or "",
            content_url=source.get("resolvedUrl") or source.get("url") or "",
            content_file=(source.get("name") or "") if source.get("kind") == "file" else "",
            content_mime=source.get("mimeType") or "", content_text=source.get("text") or "",
            supporting=mission.get("supportingMaterial") or "", translated=output.get("mode") == "translated",
            start=mission.get("startDate") or "", end=mission.get("endDate") or "",
        )


@dataclass
class Evidence:
    capabilities: dict[str, float] = field(default_factory=dict)
    domains: dict[str, float] = field(default_factory=dict)
    negated: set[str] = field(default_factory=set)
    actions: list[str] = field(default_factory=list)
    facets: Facets | None = None
    # The part of ``capabilities`` that learned terms contributed.
    learned: dict[str, float] = field(default_factory=dict)
    # The sentences (counted at . ; ! ?) where a capability was negated, and where strong evidence asked for it.
    negated_in: dict[str, set[int]] = field(default_factory=dict)
    affirmed_in: dict[str, set[int]] = field(default_factory=dict)

    def add(self, capability: str, value: float, learned: bool = False) -> None:
        self.capabilities[capability] = self.capabilities.get(capability, 0.0) + value
        if learned:
            self.learned[capability] = self.learned.get(capability, 0.0) + value

    def negate(self, capability: str, unit: int) -> None:
        self.negated_in.setdefault(capability, set()).add(unit)

    def affirm(self, capability: str, unit: int) -> None:
        self.affirmed_in.setdefault(capability, set()).add(unit)

    def settle(self) -> None:
        """A negation excludes its capability unless the same sentence or a later one asks for it: the latest
        instruction about a capability wins, and a negation inside a sentence that asks for the capability narrows it."""
        self.negated |= {capability for capability, units in self.negated_in.items()
                         if max(units) > max(self.affirmed_in.get(capability, ()), default=-1)}

    def add_domain(self, domain: str, value: float) -> None:
        self.domains[domain] = self.domains.get(domain, 0.0) + value

    def merge(self, other: "Evidence") -> None:
        for capability, value in other.capabilities.items():
            self.add(capability, value)
        for capability, value in other.learned.items():
            self.learned[capability] = self.learned.get(capability, 0.0) + value
        for domain, value in other.domains.items():
            self.add_domain(domain, value)
        self.negated |= other.negated
        self.actions += other.actions


@dataclass(frozen=True)
class Decision:
    capabilities: frozenset[str]
    totals: dict[str, float]
    excluded: frozenset[str]
    fields: dict[str, tuple[str, ...]]
    actions: tuple[str, ...]
    version: str
    inferred: dict = field(default_factory=dict)
    standard: str = ""


@dataclass(frozen=True)
class Action:
    name: str
    role: str
    implies: tuple[tuple[str, float], ...]
    default: tuple[tuple[str, float], ...]
    lanes: tuple[str, ...]


def aligned(text: str, wording_words: set[str]) -> bool:
    return bool({word for word in tokenize(text) if len(word) >= 4 and word not in STOP_WORDS} & wording_words)


def action_index(actions: dict) -> tuple[dict[str, list[tuple[tuple[str, ...], Action, tuple[str, ...]]]], frozenset[str], int]:
    """Every inflected form of every action verb, longest phrase first, keyed by its first word, with the verb's base
    form so an inflected tactical task ("seizing", "raided") is recognized as the task."""
    index: dict[str, list[tuple[tuple[str, ...], Action, tuple[str, ...]]]] = defaultdict(list)
    for name, spec in actions["classes"].items():
        action = Action(name, spec["role"], tuple(spec.get("implies", {}).items()), tuple(spec.get("default", {}).items()), tuple(spec.get("lanes", ())))
        for verb in spec["verbs"]:
            words = tokenize(verb)
            for form in verb_forms(words[0]):
                index[form].append((tuple(words[1:]), action, tuple(words)))
    for options in index.values():
        options.sort(key=lambda option: -len(option[0]))
    return index, frozenset(actions.get("cues", ())), int(actions.get("window", 5))


class Router:
    def __init__(self, entries: list[LexiconEntry], capabilities: list[Capability], registry: dict, version: str = "",
                 today: date | None = None, fields: tuple[str, ...] | None = None, actions: dict | None = None,
                 facets: bool = True, spelling: bool = True, standard: dict | None = None, doctrine: list[dict] | None = None):
        self.version = version
        self.today = today or date.today()
        self.fields = tuple(fields or WEIGHTS)
        self.reader = FacetReader(today=self.today) if facets else None
        self.spelling = spelling
        self.corrected: dict[str, str | None] = {}
        self.domain_of = {capability.id: capability.domain for capability in capabilities}
        self.terms: dict[str, list[tuple[tuple[str, ...], str, float, bool]]] = defaultdict(list)
        # Learned terms route only from a standard that passed the shadow check (by default the last validated one), never
        # above the rating they were validated at or the cap. A learned term the standard lacks waits in ``held``.
        standard = last_validated() if standard is None else standard
        self.standard = standard.get("at", "")
        validated = {(row["capability"], row["term"]): row["rating"] for row in standard.get("terms", [])}
        learned = {(entry.capability, entry.term): min(entry.weight, validated[(entry.capability, entry.term)]) for entry in entries
                   if entry.status == "observed" and (entry.capability, entry.term) in validated}
        learned = {pair: weight for pair, weight in learned.items() if weight <= OBSERVED_CAP}
        self.held = sorted({entry.term for entry in entries if entry.status == "observed" and (entry.capability, entry.term) not in learned})
        entries = [replace(entry, weight=learned[(entry.capability, entry.term)]) if entry.status == "observed" else entry
                   for entry in entries if entry.status != "observed" or (entry.capability, entry.term) in learned]
        shields: set[tuple[str, ...]] = set()
        for entry in entries:
            weight = entry.weight * TERM_SCALE
            if weight:
                words = tuple(entry.term.split())
                excludes = weight > 0 and (entry.status in ("curated", "doctrine", "reviewed") or weight >= EXCLUDE_WEIGHT)
                # Calibrated terms come from generated text that no person reviewed against doctrinal usage.
                self.terms[words[0]].append((words, entry.capability, weight, excludes, entry.status == "observed", entry.status == "calibrated"))
                split = tuple(entry.term.replace("-", " ").split())
                if len(split) > 1 and split[0] in NEGATE:
                    shields.add(split)
        for options in self.terms.values():
            options.sort(key=lambda option: -len(option[0]))
        self.actions, self.cues, self.window = action_index(actions) if actions else ({}, frozenset(), 0)
        classes = (actions or {"classes": {}})["classes"].values()
        self.blocking = frozenset(tuple(tokenize(verb)) for spec in classes for verb in spec.get("blocking", ()))
        self.blocking_nouns = frozenset(tuple(tokenize(verb)) for spec in classes for verb in spec.get("nouns", ()))
        lemmas = frozenset(tokenize(verb)[0] for spec in (actions or {"classes": {}})["classes"].values() for verb in spec["verbs"] if tokenize(verb))
        # Doctrinal terms that route nothing (order structure, tactical tasks, targeting steps) claim their words, like
        # report formats do, so "target validation" never asks for validation and "rules of engagement" for engagement.
        # A hyphenated term also matches unhyphenated ("no strike list"), and the verb-led core of a longer term routes
        # nothing either ("search and rescue" in "combat search and rescue"). Order-structure terms mark an order.
        self.structure_phrases: dict[str, list[tuple[str, ...]]] = defaultdict(list)
        self.order_phrases: set[tuple[str, ...]] = set()
        self.order_words: set[str] = set()
        doctrine_words: set[str] = set()
        for item in load_doctrine() if doctrine is None else doctrine:
            for form in (item["term"], *item.get("aliases", ())):
                for variant in dict.fromkeys((form, form.replace("-", " "))):
                    words = tuple(singular(word) for word in tokenize(variant))
                    doctrine_words.update(words)
                    if len(words) > 1 and words[0] in NEGATE:
                        shields.add(words)
                    if item["capabilities"] or not words:
                        continue
                    order = item.get("class") in ORDER_CLASSES
                    if len(words) == 1:
                        if order and len(words[0]) >= 5:
                            self.order_words.add(words[0])
                        continue
                    self.structure_phrases[words[0]].append(words)
                    if order:
                        self.order_phrases.add(words)
                    for cut in range(1, len(words) - 2):
                        if words[cut] in lemmas:
                            self.structure_phrases[words[cut]].append(words[cut:])
        self.shield_phrases = frozenset(shields)
        self.clause_verbs = CLAUSE_VERBS | lemmas
        # Report-format and depth phrases describe the output, so a shorter capability term inside one does not count
        # ("executive brief" never asks for executive profiles); an equally long lexicon term still does.
        self.output_phrases: dict[str, list[tuple[str, ...]]] = defaultdict(list)
        if self.reader:
            for key, options in self.reader.terms.items():
                for words, dimension, _ in options:
                    if dimension in ("deliverable", "depth") and len(words) > 1:
                        self.output_phrases[key].append(words)
        # Spelling correction never rewrites a doctrinal word, so it cannot break a doctrinal phrase ("assembly area").
        self.doctrine_words = frozenset(doctrine_words)
        self.vocabulary = frozenset(word for options in self.terms.values() for words, *_ in options for word in words) | lemmas
        facet_words = frozenset(word for options in self.reader.terms.values() for words, _, _ in options for word in words) if self.reader else frozenset()
        places = frozenset(word for options in self.reader.places.values() for words, _, _ in options for word in words) if self.reader else frozenset()
        self.known = STOP_WORDS | PLUMBING | GENERIC | GENERIC_VERBS | MODIFIERS | NEGATE | facet_words | places | self.cues
        # A verb form of exactly one lexicon word stands for it ("debunked" for "debunk"); nothing is guessed from stems.
        sources: dict[str, set[str]] = defaultdict(set)
        for lemma in self.vocabulary:
            if lemma.isalpha() and len(lemma) >= 4:
                for form in verb_forms(lemma) - {lemma}:
                    sources[form].add(lemma)
        self.inflections = {form: next(iter(lemmas)) for form, lemmas in sources.items()
                            if len(lemmas) == 1 and form not in self.vocabulary and form not in self.known}
        if self.reader:
            self.reader.common = self.known | self.vocabulary
            self.reader.verbs, self.reader.phrases = self.clause_verbs, self.shield_phrases
        self.hosts = {host: capability.id for capability in capabilities for host in capability.hosts}
        self.word_signals: dict[str, list[tuple[str, str]]] = defaultdict(list)
        self.phrase_signals: dict[str, list[tuple[tuple[str, ...], str]]] = defaultdict(list)
        self.toggles: dict[str, dict[str, list[str]]] = {"focus": defaultdict(list), "sources": defaultdict(list)}
        for domain in registry["domains"]:
            for signal in domain["signals"]:
                words = tuple(tokenize(signal))
                if len(words) == 1:
                    self.word_signals[words[0][:3]].append((words[0], domain["id"]))
                else:
                    self.phrase_signals[words[0]].append((words, domain["id"]))
            for kind in self.toggles:
                for value in domain[kind]:
                    self.toggles[kind][value].append(domain["id"])

    @classmethod
    def load(cls, **options) -> "Router":
        entries, version = read_lexicon()
        options.setdefault("actions", load_actions())
        return cls(entries, load_capabilities(), load_registry(), version, **options)

    def host_spans(self, text: str) -> list[tuple[str, int]]:
        """Each content host's capability with the character position where the host is written."""
        found = []
        for match in HOST.finditer(text):
            parts = match.group(1).lower().split(".")
            for start in range(len(parts) - 1):
                capability = self.hosts.get(".".join(parts[start:]))
                if capability:
                    found.append((capability, match.start()))
                    break
        return found

    def host_capabilities(self, text: str) -> set[str]:
        return {capability for capability, _ in self.host_spans(text)}

    def _spell(self, word: str) -> str:
        if not self.spelling or singular(word) in self.vocabulary or singular(word) in self.known or word in self.actions \
                or singular(word) in self.doctrine_words:
            return word
        if word in self.inflections:
            return self.inflections[word]
        if word not in self.corrected:
            self.corrected[word] = correction(word, self.vocabulary, self.known)
        return self.corrected[word] or word

    def _action_at(self, tokens: list, index: int) -> tuple[Action, int, tuple[str, ...]] | None:
        options = self.actions.get(tokens[index].text)
        if not options:
            return None
        previous = tokens[index - 1] if index and tokens[index - 1].sentence == tokens[index].sentence else None
        if previous is not None and previous.text not in self.cues and previous.text not in NEGATE and "n't" not in previous.text:
            return None
        for rest, action, lemma in options:
            end = index + 1 + len(rest)
            if end <= len(tokens) and all(tokens[index + 1 + offset].text == word for offset, word in enumerate(rest)):
                return action, end, lemma
        return None

    def _object_span(self, tokens: list, index: int, end: int) -> range:
        """A tactical task and its object: the verb through the end of its clause (the sentence, a clause word, a contrast,
        a comma that opens a new clause, or the next command)."""
        stop = end
        while stop < len(tokens) and tokens[stop].sentence == tokens[index].sentence and tokens[stop].text not in CLAUSE_WORDS \
                and tokens[stop].text not in NEGATION_STOPS and not tokens[stop].clause and not self._action_at(tokens, stop):
            stop += 1
        return range(index, stop)

    def _matches(self, keys: list[str], index: int, covered: dict[str, int]) -> dict[str, tuple[float, int, bool, bool, bool]]:
        best: dict[str, tuple[float, int, bool, bool, bool]] = {}
        for words, capability, weight, excludes, learned, generated in self.terms.get(keys[index], ()):
            end = index + len(words)
            if covered.get(capability, 0) > index or tuple(keys[index:end]) != words:
                continue
            if capability not in best or (weight, end) > best[capability][:2]:
                best[capability] = (weight, end, excludes, learned, generated)
        return best

    @staticmethod
    def _delivery(tokens: list, position: int) -> bool:
        """An email address the deliverable goes to or the owner can be reached at, not a research target: "cc ...",
        "email me at ...", "my email is ...", or "to ..." after a delivery verb given as a command ("Send the brief to ...")."""
        if position <= 0:
            return False
        # VADER keeps punctuation on words of two letters or fewer, so "cc:" stays "cc:".
        previous, sentence = tokens[position - 1].text.rstrip(".:,;"), tokens[position].sentence
        if previous in ("cc", "bcc"):
            return True
        if previous in ("at", "to", "via") and position >= 2 and tokens[position - 2].text in ("me", "us"):
            return True
        if previous == "is" and position >= 3 and tokens[position - 2].text in ("email", "address") and tokens[position - 3].text in ("my", "our"):
            return True
        if previous != "to" or tokens[position - 1].sentence != sentence:
            return False
        for index in range(position - 2, -1, -1):
            token = tokens[index]
            if token.sentence != sentence:
                break
            if token.text in DELIVERY_VERBS and (index == 0 or tokens[index - 1].sentence != sentence or token.clause
                                                 or tokens[index - 1].text in COMMAND_CUES):
                return True
        return False

    def text_evidence(self, text: str) -> Evidence:
        """Lexicon terms at their weights, scaled by VADER's degree, contrast and action factors; domain signals;
        validated identifiers; and content hosts. A negated term adds nothing, and a person-rated one excludes its
        capability unless the same sentence or a later one asks for it (see ``Evidence.settle``)."""
        found = Evidence()
        analyzed = analyze(text, self.clause_verbs, self.shield_phrases)
        plain = [singular(token.text) for token in analyzed]
        tokens = [replace(token, text=self._spell(token.text)) for token in analyzed]
        keys = [singular(token.text) for token in tokens]
        boost = [1.0] * len(tokens)
        pending: list[tuple[Action, int, int, float]] = []
        blocked: set[int] = set()
        # Report formats and route-nothing doctrine claim their words before anything else reads them; doctrine is also
        # matched on the words as written, so no spelling correction can break a doctrinal phrase.
        doctrinal: set[int] = set()
        orders = {token.unit for token, key, written in zip(tokens, keys, plain) if key in self.order_words or written in self.order_words}
        for index in range(len(keys)):
            options = [(words, False) for words in self.output_phrases.get(keys[index], ())]
            options += [(words, True) for key in dict.fromkeys((keys[index], plain[index])) for words in self.structure_phrases.get(key, ())]
            for words, structural in options:
                if tuple(keys[index:index + len(words)]) == words or (structural and tuple(plain[index:index + len(words)]) == words):
                    longest = max((end for _, end, *_ in self._matches(keys, index, {}).values()), default=index)
                    if longest - index < len(words):
                        blocked.update(range(index, index + len(words)))
                        if structural:
                            doctrinal.update(range(index, index + len(words)))
                            if words in self.order_phrases:
                                orders.add(tokens[index].unit)
                    break
        index = 0
        while index < len(tokens):
            match = self._action_at(tokens, index) if self.actions else None
            if match:
                action, end, lemma = match
                if index in doctrinal and action.role in ROUTING_ROLES:
                    pass  # a request verb inside a doctrinal term ("WARNING ORDER", "cordon and search") asks for nothing
                elif tokens[index].negated:
                    for capability, _ in action.implies:
                        found.negate(capability, tokens[index].unit)
                elif action.role in ROUTING_ROLES:
                    found.actions.append(action.name)
                    for position in range(end, min(len(tokens), end + self.window)):
                        if tokens[position].sentence != tokens[index].sentence:
                            break
                        boost[position] *= ACTION_BOOST
                    pending.append((action, index, end, tokens[index].factor))
                else:
                    found.actions.append(action.name)
                    # A task is commanded when an object follows it in its sentence. The -s form is a plural noun ("Assaults
                    # rose") or a report, and a task that is also a noun needs an article or preposition after it ("Need
                    # breach exposure" asks about breaches); a bare keyword ("assault") is a noun. Another inflection is the
                    # task only where it opens a sentence or clause ("Raided the safe house", "Interdicting smuggling"), not
                    # as an adjective after a cue ("I need blocked pages", "need retained earnings").
                    inflected = tokens[index].text != lemma[0]
                    plural = inflected and tokens[index].text in (f"{lemma[0]}s", f"{lemma[0]}es")
                    opening = index == 0 or tokens[index - 1].sentence != tokens[index].sentence or tokens[index].clause
                    commanded = end < len(tokens) and tokens[end].sentence == tokens[index].sentence and not plural \
                        and (not inflected or opening) and (lemma not in self.blocking_nouns or tokens[end].text in OBJECT_MARKERS)
                    if commanded and action.role == "maneuver" and lemma[0] not in AMBIGUOUS_TASKS:
                        doctrinal.update(range(index, end))
                        blocked.update(range(index, end))
                    if commanded and lemma in self.blocking:
                        doctrinal.update(self._object_span(tokens, index, end))
                        blocked.update(self._object_span(tokens, index, end))
            index += 1
        covered: dict[str, int] = {}
        starts: dict[int, set[str]] = defaultdict(set)
        signals: dict[tuple[str, str], float] = {}
        # A multi-word term claims its words: a shorter term of another capability inside it counts only if it weighs
        # more ("executive order" never asks for executives).
        claimed: dict[int, tuple[int, int, str, float]] = {}
        for index in range(len(keys)):
            for capability, (weight, end, *_) in self._matches(keys, index, {}).items():
                if end - index < 2:
                    continue
                for position in range(index, end):
                    held = claimed.get(position)
                    if held is None or (end - index, weight) > (held[1] - held[0], held[3]):
                        claimed[position] = (index, end, capability, weight)
        for index, token in enumerate(tokens):
            matches = {} if index in blocked else self._matches(keys, index, covered)
            if index in claimed:
                start, end, owner, strength = claimed[index]
                matches = {capability: match for capability, match in matches.items()
                           if capability == owner or match[1] > end or match[1] - index >= end - start or match[0] > strength}
            for capability, (weight, end, excludes, learned, generated) in matches.items():
                if generated and token.unit in orders:
                    continue
                covered[capability] = end
                starts[index].add(capability)
                if token.negated:
                    if excludes:
                        found.negate(capability, token.unit)
                else:
                    found.add(capability, weight * token.factor * boost[index], learned)
                    if excludes:
                        found.affirm(capability, token.unit)
            if token.negated or index in doctrinal:  # words doctrine or a tactical task claimed signal no domain either
                continue
            for signal, domain in self.word_signals.get(token.text[:3], ()):
                if stem_matches(signal, token.text):
                    signals[(signal, domain)] = max(signals.get((signal, domain), 0.0), token.factor)
            for words, domain in self.phrase_signals.get(token.text, ()):
                end = index + len(words)
                if end <= len(tokens) and all(tokens[index + offset].text == word for offset, word in enumerate(words[:-1])) \
                        and stem_matches(words[-1], tokens[end - 1].text):
                    signals[(" ".join(words), domain)] = max(signals.get((" ".join(words), domain), 0.0), token.factor)
        defaults: dict[str, float] = {}
        for action, index, end, factor in pending:
            named = starts.get(index, set())
            for capability, weight in action.implies:
                if capability not in named:
                    found.add(capability, weight * TERM_SCALE * factor)
                    found.affirm(capability, tokens[index].unit)
            window = [position for position in range(end, min(len(tokens), end + self.window)) if tokens[position].sentence == tokens[index].sentence]
            if action.default and not any(starts.get(position) or position in doctrinal for position in window):
                for capability, weight in action.default:
                    defaults[capability] = max(defaults.get(capability, 0.0), weight * TERM_SCALE * factor)
        for capability, value in defaults.items():
            found.add(capability, value)
        for (_, domain), factor in signals.items():
            found.add_domain(domain, SIGNAL_EVIDENCE * factor)
        # Identifiers and hosts count where they are written: a negated one adds nothing, and an address the deliverable
        # is sent to is not a research target.
        offsets = [match.start() for match in re.finditer(r"\S+", text)]
        first: dict[int, int] = {}
        for position, token in enumerate(tokens):
            first.setdefault(token.raw, position)

        def located(offset: int) -> int | None:
            raw = bisect_right(offsets, offset) - 1
            while 0 <= raw < len(offsets):
                if raw in first:
                    return first[raw]
                raw += 1
            return None

        seen: set[str] = set()
        for kind, capability, offset in identifier_spans(text):
            position = located(offset)
            if kind in seen or (position is not None and (tokens[position].negated or (kind == "email" and self._delivery(tokens, position)))):
                continue
            seen.add(kind)
            found.add(capability, IDENTIFIER_EVIDENCE)
            found.affirm(capability, tokens[position].unit if position is not None else 0)
        hosted: set[str] = set()
        for capability, offset in self.host_spans(text):
            position = located(offset)
            if capability in hosted or (position is not None and tokens[position].negated):
                continue
            hosted.add(capability)
            found.add(capability, HOST_EVIDENCE)
            found.affirm(capability, tokens[position].unit if position is not None else 0)
        found.settle()
        return found

    def field_evidence(self, intake: Intake) -> dict[str, Evidence]:
        facets = self.reader.read(" . ".join(part for part in (intake.wording(), *(value for _, value in intake.cues)) if part)) if self.reader else Facets()
        inferred_names = {value for kind, value in facets.entities
                          if not any(self.terms.get(singular(word)) for word in tokenize(value))}
        entities = sorted({value.strip() for kind, value in intake.targets if kind in ENTITY_KINDS and value.strip()} | inferred_names, key=len, reverse=True)
        target_mask = re.compile("|".join(rf"(?<!\w){re.escape(entity)}(?!\w)" for entity in entities), re.IGNORECASE) if entities else None
        everything = sorted(set(entities) | ({intake.name.strip()} if intake.name.strip() else set()), key=len, reverse=True)
        full_mask = re.compile("|".join(rf"(?<!\w){re.escape(entity)}(?!\w)" for entity in everything), re.IGNORECASE) if everything else None

        def lookup(text: str, mask: re.Pattern[str] | None = full_mask) -> Evidence:
            return self.text_evidence(mask.sub(MASK, text) if mask and text else text)

        fields = {
            "wording": lookup(intake.wording()),
            "cues": lookup(" . ".join(value for _, value in sorted(intake.cues))),
            "keywords": lookup(" . ".join(sorted(intake.keywords))),
            "deliverable": lookup(intake.deliverable),
            "content_text": lookup(intake.content_text),
            "supporting": lookup(intake.supporting),
            "name": lookup(intake.name, target_mask),
        }
        features = Evidence()
        for feature in sorted(intake.features):
            if feature in FEATURES:
                features.add(FEATURES[feature], TOGGLE_EVIDENCE)
        fields["features"] = features
        for kind in ("focus", "sources"):
            toggles = Evidence()
            for value in sorted(set(getattr(intake, kind))):
                domains = self.toggles[kind].get(value, [])
                for domain in domains:
                    toggles.add_domain(domain, TOGGLE_EVIDENCE / len(domains))
            fields[kind] = toggles
        targets = Evidence()
        for kind, value in sorted(intake.targets):
            if kind in ("url", "social-url"):
                for capability in self.host_capabilities(value):
                    targets.add(capability, HOST_EVIDENCE)
                for _, capability in identifier_hits(value):
                    targets.add(capability, IDENTIFIER_EVIDENCE)
            elif kind == "person":
                targets.add_domain(PERSON_DOMAIN, SIGNAL_EVIDENCE)
            elif kind in ("thing", "other"):
                targets.merge(lookup(value))
        targets.negated.clear()
        fields["targets"] = targets
        inferred = Evidence(facets=facets)
        for capability, weight in facets.capabilities.items():
            inferred.add(capability, weight * TERM_SCALE)
        for domain, weight in facets.domains.items():
            inferred.add_domain(domain, weight)
        fields["inferred"] = inferred
        locality = Evidence()
        if intake.translated:
            locality.add(LOCALITY_CAPABILITY, LOCALITY_EVIDENCE)
        fields["locality"] = locality
        content_type = Evidence()
        for capability in self.host_capabilities(intake.content_url):
            content_type.add(capability, HOST_EVIDENCE)
        for _, capability in identifier_hits(intake.content_url):
            content_type.add(capability, IDENTIFIER_EVIDENCE)
        if intake.content_file.lower().endswith(MEDIA_SUFFIXES) or intake.content_mime.lower().startswith(("audio/", "video/")):
            content_type.add(MEDIA_CAPABILITY, RECORDING_EVIDENCE)
        fields["content_type"] = content_type
        dates = Evidence()
        boundary = intake.end or intake.start
        if boundary:
            try:
                recent = date.fromisoformat(boundary[:10]) >= self.today - timedelta(days=RECENT_DAYS)
            except ValueError:
                recent = False
            if recent:
                dates.add(RECENCY_CAPABILITY, RECENCY_EVIDENCE)
        fields["dates"] = dates
        return fields

    def decide(self, intake: Intake, fields: dict[str, Evidence] | None = None) -> Decision:
        fields = fields or self.field_evidence(intake)
        wording_words = {word for word in tokenize(intake.wording()) if len(word) >= 4 and word not in STOP_WORDS}
        free_text = {"content_text": intake.content_text, "supporting": intake.supporting, "name": intake.name}
        scores: dict[str, float] = {}
        learned: dict[str, float] = defaultdict(float)
        support: dict[str, set[str]] = defaultdict(set)
        by_field: dict[str, dict[str, float]] = {}
        for name in self.fields:
            if name in FREE_TEXT and not aligned(free_text[name], wording_words):
                continue
            weight = WEIGHTS[name]
            for capability, value in fields[name].capabilities.items():
                scores[capability] = scores.get(capability, 0.0) + weight * value
                support[capability].add(name)
            for capability, value in fields[name].learned.items():
                learned[capability] += weight * value
            by_field[name] = {domain: weight * value for domain, value in fields[name].domains.items()}
        excluded = frozenset(fields["wording"].negated) if "wording" in self.fields else frozenset()
        needed, totals = set(), {}
        for capability, score in scores.items():
            if capability in excluded or score <= 0:
                continue
            domain = self.domain_of.get(capability)
            corroboration = sum(values.get(domain, 0.0) for name, values in by_field.items() if name not in support[capability])
            # Evidence that names the capability itself, apart from learned terms. Domain corroboration only supports
            # such evidence, so learned terms with a toggle's corroboration never decide a capability alone.
            own = score - learned[capability]
            core = own + CORROBORATION * min(corroboration, CORROBORATION_CAP)
            total = core + min(learned[capability], LEARNED_LIMIT)
            totals[capability] = round(total, 4)
            if total >= THRESHOLD and own > 1e-9:
                needed.add(capability)
        actions = tuple(dict.fromkeys(action for name in ("wording", "cues") if name in self.fields for action in fields[name].actions))
        facets = fields["inferred"].facets if "inferred" in fields and fields["inferred"].facets else Facets()
        return Decision(frozenset(needed), totals, excluded, {capability: tuple(sorted(support[capability])) for capability in needed}, actions, self.version,
                        facets.intake(), self.standard)


def plan(decision: Decision, profiles: dict | None = None, actions: dict | None = None, tools_per_capability: int = 8) -> dict:
    """Correlates a decision with the 12 agents and with the tools that currently serve each capability. The decision
    never depends on this data: tools and agents are looked up after it."""
    profiles = profiles or json.loads(PROFILES_PATH.read_text())
    actions = actions or load_actions()
    lanes = sorted({lane for name in decision.actions for lane in actions["classes"][name].get("lanes", ())}, key=lambda lane: int(lane[1:]))
    return {"lexicon": decision.version, "learned_standard": decision.standard or None,
            "capabilities": {capability: {"total": decision.totals[capability], "fields": list(decision.fields[capability]),
                                          "agents": profiles["capabilityAgents"].get(capability, {"primary": [], "eligible": []}),
                                          "tools": profiles["capabilityTools"].get(capability, [])[:tools_per_capability]}
                             for capability in sorted(decision.capabilities, key=lambda item: -decision.totals[item])},
            "actions": {"recognized": list(decision.actions), "lanes": lanes},
            "inferred_intake": decision.inferred,
            "below_threshold": {capability: total for capability, total in sorted(decision.totals.items(), key=lambda item: -item[1])
                                if capability not in decision.capabilities},
            "excluded_by_wording": sorted(decision.excluded)}
