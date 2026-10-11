"""Facets: the scope an owner implies in plain words when the intake is otherwise empty.

From the mission wording alone, the reader infers who is being researched (a person or an organization, and their
names), where (places, and whether collection is foreign), when (a date window and whether the need is recent or
historical), which sources (social, mainstream, local, government, academic, dark web and named platforms), which
media (images, video, audio, documents) and what report (TraceGrid's deliverable format and depth). The results use
TraceGrid's own intake vocabulary so the Conductor can prefill an empty intake, and they add supporting routing
evidence that never decides a capability alone. Everything is deterministic.
"""
from __future__ import annotations

import calendar
import json
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

from .text import CLAUSE_VERBS, STOP_WORDS, analyze, singular, tokenize

DATA = Path(__file__).resolve().parents[3] / "data" / "routing"
FACETS_PATH = DATA / "facets.json"
PLACES_PATH = DATA / "places.json"
# Place names that are also common words or first names count only when capitalized, as do all short names.
AMBIGUOUS_PLACES = frozenset("us jordan chad turkey georgia guinea niger gulf washington victoria america car drc rok prc".split())
ORGANIZATION_WORDS = frozenset("group bank ministry agency party corporation company holdings technologies labs partners services media news network "
                               "foundation institute university council authority cartel militia front brigade association union fund capital "
                               "mining logistics shipping energy health motors airlines airways pharma pharmaceuticals therapeutics biotech systems "
                               "solutions dynamics industries aerospace defense security ventures trading telecom communications petroleum oil gas "
                               "chemicals steel foods retail consulting analytics insurance investments properties resources electronics".split())
MONTHS = {name.lower(): index for index, name in enumerate(calendar.month_name) if name} | {name.lower(): index for index, name in enumerate(calendar.month_abbr) if name}
NUMBERS = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
           "twelve": 12, "few": 3, "couple": 2, "several": 5}
UNITS = {"day": 1, "week": 7, "month": 30, "year": 365}
RECENT_DAYS = 7
WORD = re.compile(r"[A-Za-z][A-Za-z'&.\-]*[A-Za-z]|[A-Za-z]|\d[\w/\-]*")


@dataclass(frozen=True)
class Facets:
    entities: tuple[tuple[str, str], ...] = ()
    kinds: tuple[str, ...] = ()
    places: tuple[str, ...] = ()
    foreign: bool = False
    sources: tuple[str, ...] = ()
    platforms: tuple[str, ...] = ()
    media: tuple[str, ...] = ()
    conflicts: tuple[tuple[str, str], ...] = ()
    industries: tuple[str, ...] = ()
    candidates: tuple[str, ...] = ()
    languages: tuple[str, ...] = ()
    window: tuple[str, str] | None = None
    recency: str | None = None
    deliverable: str | None = None
    depth: str | None = None
    focus: tuple[str, ...] = ()
    source_ids: tuple[str, ...] = ()
    features: tuple[str, ...] = ()
    capabilities: dict[str, float] = field(default_factory=dict)
    domains: dict[str, float] = field(default_factory=dict)

    def intake(self) -> dict:
        """What the reader would prefill, in the shape of TraceGrid's intake fields."""
        return {"focus": list(self.focus), "sources": list(self.source_ids), "features": list(self.features),
                "searchTargets": [{"kind": kind, "value": value} for kind, value in self.entities] + [{"kind": "place", "value": place} for place in self.places],
                "window": list(self.window) if self.window else None, "recency": self.recency, "deliverable": self.deliverable, "depth": self.depth,
                "entityKinds": list(self.kinds), "foreign": self.foreign, "sourceTypes": list(self.sources), "platforms": list(self.platforms),
                "media": list(self.media), "conflicts": [{"platform": platform, "media": item} for platform, item in self.conflicts],
                "industries": list(self.industries), "candidateEntities": list(self.candidates), "sourceLanguages": list(self.languages)}


def _key(phrase: str) -> tuple[str, ...]:
    return tuple(singular(word) for word in tokenize(phrase))


class FacetReader:
    def __init__(self, facets: dict | None = None, places: dict | None = None, today: date | None = None, common: frozenset[str] = frozenset()):
        facets = facets or json.loads(FACETS_PATH.read_text())
        places = places or json.loads(PLACES_PATH.read_text())
        self.today = today or date.today()
        self.spec = facets
        self.common = common | STOP_WORDS
        # Clause verbs and negation-led terms for the negation scope; the router passes its own.
        self.verbs: frozenset[str] = CLAUSE_VERBS
        self.phrases: frozenset[tuple[str, ...]] = frozenset()
        self.platform_media = {platform: frozenset(media) for platform, media in facets.get("platformMedia", {}).items()}
        self.platform_capabilities = {platform: capability for capability, platforms in facets.get("platformCapabilities", {}).items() for platform in platforms}
        self.terms: dict[str, list[tuple[tuple[str, ...], str, str]]] = defaultdict(list)

        def add(phrase: str, dimension: str, value: str) -> None:
            key = _key(phrase)
            if key:
                self.terms[key[0]].append((key, dimension, value))

        for dimension in ("entity", "source", "media", "time"):
            for value, spec in facets[dimension].items():
                for phrase in spec.get("terms", ()):
                    add(phrase, dimension, value)
        for platform, names in facets["source"]["social"]["platforms"].items():
            for name in names:
                add(name, "platform", platform)
        for dimension in ("deliverable", "depth"):
            for value, phrases in facets[dimension].items():
                for phrase in phrases:
                    add(phrase, dimension, value)
        for industry, spec in facets.get("industries", {}).items():
            for phrase in spec["terms"]:
                add(phrase, "industry", industry)
        for language, names in facets.get("languages", {}).items():
            for name in names:
                add(name, "language", language)
        for options in self.terms.values():
            options.sort(key=lambda option: -len(option[0]))
        self.honorifics = frozenset(facets["entity"]["person"]["honorifics"])
        self.suffixes = frozenset(facets["entity"]["organization"]["suffixes"])
        self.places: dict[str, list[tuple[tuple[str, ...], str, bool]]] = defaultdict(list)
        for command, entries in places["countries"].items():
            for entry in entries:
                names = entry.split("|")
                for name in names:
                    self._place(name, names[0], names[0] == "United States")
        for state in places["us_states"]:
            self._place(state, state, True)
        for region in places["regions"]:
            self._place(region, region, False)
        for city in places["cities"]["United States"]:
            self._place(city, city, True)
        for city in places["cities"]["foreign"]:
            self._place(city, city, False)
        for options in self.places.values():
            options.sort(key=lambda option: -len(option[0]))

    def _place(self, name: str, canonical: str, domestic: bool) -> None:
        words = tuple(word.lower().strip(".") for word in WORD.findall(name))
        if words:
            self.places[words[0]].append((words, canonical, domestic))

    def _find_places(self, raw: list[str]) -> list[tuple[int, int, str, bool]]:
        found = []
        lowered = [word.lower().strip(".") for word in raw]
        index = 0
        while index < len(raw):
            match = None
            for words, canonical, domestic in self.places.get(lowered[index], ()):
                end = index + len(words)
                if tuple(lowered[index:end]) != words:
                    continue
                short = len(words) == 1 and (len(words[0]) < 5 or words[0] in AMBIGUOUS_PLACES)
                if short and not raw[index][:1].isupper():
                    continue
                if len(words) == 1 and end < len(raw) and raw[end][:1].isupper() and lowered[end] not in self.places and raw[index][:1].isupper():
                    continue
                match = (index, end, canonical, domestic)
                break
            if match:
                found.append(match)
                index = match[1]
            else:
                index += 1
        return found

    def _entities(self, raw: list[str], taken: set[int]) -> list[tuple[str, str]]:
        found: list[tuple[str, str]] = []
        index = 0
        while index < len(raw):
            word = raw[index]
            lower = word.lower().strip(".")
            if lower in self.honorifics and index + 1 < len(raw) and raw[index + 1][:1].isupper():
                end = index + 1
                while end < len(raw) and raw[end][:1].isupper() and end - index <= 3 and end not in taken:
                    end += 1
                if end > index + 1:
                    found.append(("person", " ".join(raw[index + 1:end])))
                    index = end
                    continue
            if word[:1].isupper() and index not in taken and word.lower() not in STOP_WORDS:
                end = index
                while end < len(raw) and raw[end][:1].isupper() and end not in taken and end - index < 5:
                    end += 1
                span = raw[index:end]
                trailing = raw[end].lower().strip(".,") if end < len(raw) else ""
                if len(span) >= 1 and trailing in self.suffixes:
                    found.append(("organization", " ".join(span + [raw[end]]).rstrip(".,")))
                    index = end + 1
                    continue
                if len(span) >= 2 and (span[-1].lower().strip(".,") in self.suffixes or any(word.lower() in ORGANIZATION_WORDS for word in span[1:])):
                    found.append(("organization", " ".join(span).rstrip(".,")))
                    index = end
                    continue
                names = [word for word in span if word.isalpha() and word.lower() not in self.common and word.lower() not in ORGANIZATION_WORDS]
                if 2 <= len(names) <= 3 and len(names) == len(span) - (span[0].lower() in self.common):
                    found.append(("person", " ".join(names)))
                    index = end
                    continue
            index += 1
        return found

    def _window(self, text: str) -> tuple[date, date] | None:
        lowered = text.lower()
        today = self.today
        spans: list[tuple[date, date]] = []
        for match in re.finditer(r"\b(?:last|past|previous)\s+(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|few|couple|several)?\s*(?:of\s+)?(day|week|month|year)s?\b", lowered):
            count = NUMBERS.get(match.group(1) or "a", None) if not (match.group(1) or "").isdigit() else int(match.group(1))
            spans.append((today - timedelta(days=(count or 1) * UNITS[match.group(2)]), today))
        for phrase, start, end in (("yesterday", today - timedelta(days=1), today - timedelta(days=1)), ("today", today, today), ("tonight", today, today),
                                   ("this morning", today, today), ("this week", today - timedelta(days=today.weekday()), today),
                                   ("this month", today.replace(day=1), today), ("this year", today.replace(month=1, day=1), today),
                                   ("over the weekend", today - timedelta(days=(today.weekday() + 2) % 7 or 7), today)):
            if re.search(rf"\b{phrase}\b", lowered):
                spans.append((start, end))
        if re.search(r"\blast year\b", lowered):
            spans.append((date(today.year - 1, 1, 1), date(today.year - 1, 12, 31)))
        for match in re.finditer(r"\b(19\d{2}|20\d{2})\s*(?:-|to|through|until)\s*(19\d{2}|20\d{2})\b", lowered):
            spans.append((date(int(match.group(1)), 1, 1), min(today, date(int(match.group(2)), 12, 31))))
        for match in re.finditer(r"\bsince\s+(?:(" + "|".join(MONTHS) + r")\s+)?(19\d{2}|20\d{2})\b", lowered):
            spans.append((date(int(match.group(2)), MONTHS.get(match.group(1) or "", 1), 1), today))
        for match in re.finditer(r"\b(?:in|during|throughout)\s+(19\d{2}|20\d{2})\b", lowered):
            year = int(match.group(1))
            spans.append((date(year, 1, 1), min(today, date(year, 12, 31))))
        for match in re.finditer(r"\bq([1-4])\s+(19\d{2}|20\d{2})\b", lowered):
            quarter, year = int(match.group(1)), int(match.group(2))
            end_month = quarter * 3
            spans.append((date(year, end_month - 2, 1), date(year, end_month, calendar.monthrange(year, end_month)[1])))
        for match in re.finditer(r"\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b", lowered):
            try:
                day = date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
                spans.append((day, day))
            except ValueError:
                pass
        for match in re.finditer(r"\b(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(19\d{2}|20\d{2}))?\b", lowered):
            try:
                day = date(int(match.group(3) or today.year), MONTHS[match.group(1)], int(match.group(2)))
                spans.append((day, day))
            except ValueError:
                pass
        if not spans:
            return None
        return min(span[0] for span in spans), max(span[1] for span in spans)

    def read(self, text: str) -> Facets:
        tokens = analyze(text, self.verbs, self.phrases)
        keys = [singular(token.text) for token in tokens]
        hits: dict[str, list[str]] = defaultdict(list)
        index = 0
        while index < len(tokens):
            length, found = 0, []
            for words, dimension, value in self.terms.get(keys[index], ()):
                if len(words) < length:
                    break
                if tuple(keys[index:index + len(words)]) == words:
                    length = len(words)
                    found.append((dimension, value))
            if found:
                if not tokens[index].negated:
                    for dimension, value in found:
                        hits[dimension].append(value)
                index += length
            else:
                index += 1
        raw = WORD.findall(text)
        letters = [char for char in text if char.isalpha()]
        shouting = len(raw) >= 3 and sum(char.isupper() for char in letters) > 0.8 * len(letters)
        if shouting:
            raw = [word.lower() for word in raw]
        places = self._find_places(raw)
        taken = {position for start, end, _, _ in places for position in range(start, end)}
        entities = [] if shouting else self._entities(raw, taken)
        window = self._window(text)
        recency = None
        if window and date.fromisoformat(str(window[0])) >= self.today - timedelta(days=30) and window[1] >= self.today - timedelta(days=RECENT_DAYS):
            recency = "recent"
        elif window and window[1] < self.today - timedelta(days=365):
            recency = "historical"
        if hits.get("time"):
            recency = recency or max(set(hits["time"]), key=hits["time"].count)
        kinds = list(dict.fromkeys([kind for kind, _ in entities] + hits.get("entity", [])))
        sources = list(dict.fromkeys(hits.get("source", []) + (["social"] if hits.get("platform") else [])))
        media = list(dict.fromkeys(hits.get("media", [])))
        deliverable = max(set(hits["deliverable"]), key=lambda value: (hits["deliverable"].count(value), value)) if hits.get("deliverable") else None
        depth = "deep" if "deep" in hits.get("depth", []) else "brief" if "brief" in hits.get("depth", []) else None
        foreign = any(not domestic for _, _, _, domestic in places)
        focus: list[str] = []
        source_ids: list[str] = list(dict.fromkeys(hits.get("platform", [])))
        features: list[str] = []
        capabilities: dict[str, float] = defaultdict(float)
        domains: dict[str, float] = defaultdict(float)
        for dimension, values in (("entity", kinds), ("source", sources), ("media", media), ("time", [recency] if recency else [])):
            for value in values:
                spec = self.spec[dimension].get(value)
                if not spec:
                    continue
                infers = spec.get("infers", {})
                focus += infers.get("focus", [])
                source_ids += infers.get("sources", [])
                features += infers.get("features", [])
                for domain, weight in spec.get("domains", {}).items():
                    domains[domain] = max(domains[domain], weight)
                for capability, weight in spec.get("capabilities", {}).items():
                    capabilities[capability] = weight if weight < 0 else max(capabilities[capability], weight)
        if foreign:
            source_ids += ["foreign-media", "foreign-local", "foreign-government"]
            features.append("regional")
            capabilities["news.regional"] = max(capabilities["news.regional"], 1.0)
        industries = list(dict.fromkeys(hits.get("industry", [])))
        candidates = list(dict.fromkeys(name for industry in industries for name in self.spec["industries"][industry]["candidates"]))
        if industries:
            kinds = list(dict.fromkeys(kinds + ["organization"]))
            focus += self.spec["entity"]["organization"]["infers"]["focus"]
            capabilities["corp.company_data"] = max(capabilities["corp.company_data"], 2.0)
            domains["corporate-due-diligence"] = max(domains["corporate-due-diligence"], 2.0)
        languages = list(dict.fromkeys(hits.get("language", [])))
        if any(language != "English" for language in languages):
            foreign = True
            source_ids += ["foreign-media", "foreign-local"]
            features.append("regional")
            capabilities["news.regional"] = max(capabilities["news.regional"], 1.5)
        named = list(dict.fromkeys(hits.get("platform", [])))
        carried = [item for item in media if item in {"images", "video", "audio", "live", "text"}]
        conflicts: list[tuple[str, str]] = []
        if named:
            conflicts = [(platform, item) for platform in named for item in carried if item not in self.platform_media.get(platform, frozenset())]
            for platform in named:
                capability = self.platform_capabilities.get(platform)
                if capability:
                    capabilities[capability] = max(capabilities[capability], 2.0)
        elif carried and ("social" in sources or not sources):
            able = [platform for platform, kinds in self.platform_media.items() if all(item in kinds for item in carried)] or \
                   [platform for platform, kinds in self.platform_media.items() if any(item in kinds for item in carried)]
            source_ids += able
        return Facets(entities=tuple(dict.fromkeys(entities)), kinds=tuple(kinds), places=tuple(dict.fromkeys(place for _, _, place, _ in places)),
                      foreign=foreign, sources=tuple(sources), platforms=tuple(named), media=tuple(media), conflicts=tuple(conflicts),
                      industries=tuple(industries), candidates=tuple(candidates), languages=tuple(languages),
                      window=(window[0].isoformat(), window[1].isoformat()) if window else None, recency=recency, deliverable=deliverable, depth=depth,
                      focus=tuple(dict.fromkeys(focus)), source_ids=tuple(dict.fromkeys(source_ids)), features=tuple(dict.fromkeys(features)),
                      capabilities=dict(capabilities), domains=dict(domains))
