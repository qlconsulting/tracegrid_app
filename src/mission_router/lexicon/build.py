"""Builds GRIDLOCK, the TraceGrid routing lexicon, with its tool profiles and review sheet.

Words map to capabilities, never to tools. The routing lexicon holds only tool-agnostic evidence: curated seeds and
paraphrases (capabilities.json), U.S. doctrinal terms (doctrine.json) and terms owners and analysts rated on the review
sheet. Adding, changing or removing a tool therefore never changes the lexicon or which capabilities a mission needs;
the build checks this on every run. Tools join capabilities only through the tool profiler, which scores each tool's own
metadata and its provider's description against that vocabulary, so a new MCP or API is profiled without editing the
taxonomy. Agents come from each capability's domain clusters in the shared registry.

The construction follows VADER's: several independent raters rate every term and capability from 0 to 4, and the
lexicon keeps their mean, standard deviation and raw ratings. The raters are

    curated      4 for a seed, 3 for a paraphrase, 0 when the term is curated for another capability
    doctrine     the weight doctrine.json gives the term for this capability
    calibration  owner-authorized generated vocabulary (see ``calibration_terms``)
    documentation 3 for a term reviewed from the MCP servers' documentation (documentation/vocabulary.json)
    specificity  4 * (1 - log(capabilities whose vocabulary has the term) / log(all capabilities))
    vocabulary   4 * the share of the term's words in the capability's own label, description, seeds, paraphrases and
                 domain signals (abstains when the term has only plumbing words)
    reviewer_n   owner and analyst ratings from the review sheet; once two people have rated a pair, theirs decide it

Terms mined from tool metadata are candidates for the review sheet only. They are rated by the same raters plus
``position`` (where the term appears: tool name 4, parameter value 3, description 2, parameter name 1) and ``support``
(how many of the capability's tools use it), and they route only after two people rate them.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from ..registry import DEFAULT_PATH as REGISTRY_PATH
from .identifiers import IDENTIFIERS
from .text import STOP_WORDS, singular, split_identifier, stem_matches, term_key, tokenize

DATA = Path(__file__).resolve().parents[3] / "data" / "routing"
CAPABILITIES_PATH = DATA / "capabilities.json"
DOCTRINE_PATH = DATA / "doctrine.json"
DOCUMENTATION_PATH = DATA / "documentation" / "vocabulary.json"
DOCUMENTATION_RATING = 3.0
ACTIONS_PATH = DATA / "actions.json"
CATALOG_PATH = DATA / "tool-catalog.json"
APP_PROVIDERS_PATH = DATA / "app-providers.json"
PINS_PATH = DATA / "tool-pins.json"
GENERIC_PATH = DATA / "generic-words.txt"
LEXICON_PATH = DATA / "routing_lexicon.tsv"
PROFILES_PATH = DATA / "tool-profiles.json"
REVIEW_PATH = DATA / "review-sheet.tsv"
REPORT_PATH = DATA / "lexicon-report.md"
GOLD_PATH = DATA / "eval" / "gold-missions.jsonl"

TIER_NAME, TIER_VALUE, TIER_TEXT, TIER_MODIFIER = 4, 3, 2, 1
KEEP_WEIGHT = 1.5
MAX_STDEV = 1.25
HEAVY = 3.0
STRONG = 2.5
PLUMBING_SHARE = 0.3
PROVIDER_PRIOR = 3.0
DOMAIN_PRIOR = 1.0
NAMESPACE_SHARE = 0.8
SUPPORT_TOOLS = 3
DECIDING_REVIEWERS = 2
REVIEW_ROWS = 20
REVIEW_TARGET = 0.8
GOLD_MINIMUM = 100
GOLD_TARGET = 0.75
MIN_TERMS = 10
MIN_PARAPHRASES = 2

GENERIC_VERBS = frozenset("""
get list search find fetch retrieve query lookup look create update delete remove set add run start stop check read write
return returns show use make send save load unload describe provide provides allow allows support supports manage close
view open edit apply trigger execute invoke clear turn say says said tell generate convert build need want give take keep
help compare include produce
""".split())
PLUMBING = frozenset("""
id ids limit offset page pages cursor next max min maximum minimum results result format fields field query url uri name
names type types value values key keys token tokens api mcp tool tools server request response data json string integer
number boolean object array optional required default defaults true false null text items item count sort order filter
filters param params parameter parameters option options config mode status date dates time timestamp summary details
detail info information description title output input content include including based given specific available e.g eg
provided using used returned per whether oauth
""".split())
MODIFIERS = frozenset("""
new current latest recent public global real-time realtime live detailed full basic advanced top best official various
multiple single every
""".split())
# A tool whose name starts with one of these, or uses only these, manages the provider account rather than collecting.
ADMIN_WORDS = frozenset("""
account accounts billing portal upgrade usage credit credits balance subscription quota api key keys token tokens tool
tools auth authenticate authentication login logout password access vault vaults credential credentials cache setup
settings preferences preference help docs documentation version health ping feedback suggest improvement whoami user
users webhook webhooks
""".split())
SHORT_OK = frozenset("ais cpi eps rsi cik nih tts acs ucr seo svg css pdf gdp faa sec fbi lei ipo etf acled ofac".split())
WORD_OK = re.compile(r"[a-z][a-z0-9]{2,}(?:-[a-z0-9]+)*|[a-z]{2}-[a-z0-9]+|[a-z]-[a-z]{3,}|\d{1,2}-[a-z]")
HUMAN_RATERS = ("curated", "doctrine")


@dataclass(frozen=True)
class Capability:
    id: str
    domain: str
    label: str
    description: str
    seeds: tuple[str, ...]
    paraphrases: tuple[str, ...]
    anti: tuple[tuple[str, float], ...] = ()
    hosts: tuple[str, ...] = ()


@dataclass(frozen=True)
class Candidate:
    term: str
    tier: int
    source: str


@dataclass
class Entry:
    term: str
    capability: str
    ratings: dict[str, float]
    sources: list[str] = field(default_factory=list)

    @property
    def deciding(self) -> list[float]:
        people = [score for name, score in self.ratings.items() if name.startswith("reviewer")]
        return people if len(people) >= DECIDING_REVIEWERS else list(self.ratings.values())

    @property
    def weight(self) -> float:
        return round(statistics.fmean(self.deciding), 2)

    @property
    def stdev(self) -> float:
        scores = self.deciding
        return round(statistics.pstdev(scores), 2) if len(scores) > 1 else 0.0

    @property
    def reviewed(self) -> bool:
        return any(name.startswith("reviewer") for name in self.ratings)

    @property
    def status(self) -> str:
        if self.reviewed:
            return "reviewed"
        if self.ratings.get("curated", 0.0) < 0:
            return "anti"
        if self.ratings.get("curated", 0.0) > 0:
            return "curated"
        if self.ratings.get("doctrine", 0.0) > 0:
            return "doctrine"
        if self.ratings.get("calibration", 0.0) > 0:
            return "calibrated"
        if self.ratings.get("documentation", 0.0) > 0:
            return "documented"
        return "observed" if "observed" in self.ratings else "candidate"

    @property
    def evidence(self) -> bool:
        return any(name not in ("specificity", "vocabulary") for name in self.ratings)


def load_capabilities(path: Path = CAPABILITIES_PATH) -> list[Capability]:
    raw = json.loads(path.read_text())
    capabilities = []
    for item in raw["capabilities"]:
        capabilities.append(Capability(
            id=item["id"], domain=item["domain"], label=item["label"], description=item["description"],
            seeds=tuple(dict.fromkeys(term_key(term) for term in item["seeds"])),
            paraphrases=tuple(dict.fromkeys(term_key(term) for term in item["paraphrases"])),
            anti=tuple((term_key(term), float(weight)) for term, weight in item.get("anti", {}).items()),
            hosts=tuple(host.lower() for host in item.get("hosts", ())),
        ))
    ids = [capability.id for capability in capabilities]
    if len(ids) != len(set(ids)):
        raise ValueError("Capability ids must be unique.")
    return capabilities


def load_doctrine(path: Path = DOCTRINE_PATH) -> list[dict]:
    return json.loads(path.read_text())["terms"]


def load_actions(path: Path = ACTIONS_PATH) -> dict:
    return json.loads(path.read_text())


def load_catalog(path: Path = CATALOG_PATH) -> dict[str, dict]:
    return json.loads(path.read_text())["servers"]


def load_pins(path: Path = PINS_PATH) -> dict[str, dict]:
    return json.loads(path.read_text())["providers"] if path.exists() else {}


CALIBRATION_PATH = DATA / "calibration" / "corpus.json"
# A calibrated term recurs in at least two of one capability's generated asks and in no other capability's; one that
# recurs in three identifies the capability alone, like a seed.
CALIBRATION_MIN_ASKS = 2
CALIBRATION_SEED_ASKS = 3


def load_calibration(path: Path = CALIBRATION_PATH) -> dict[str, dict[str, list[str]]]:
    """The owner-authorized calibration corpus: generated asks and vocabulary per capability (see ``calibration_terms``)."""
    return json.loads(path.read_text()) if path.exists() else {}


def load_documentation(path: Path = DOCUMENTATION_PATH) -> list[dict]:
    """The reviewed documentation vocabulary: terms from the MCP servers' own documentation, frozen with their providers."""
    return json.loads(path.read_text())["terms"] if path.exists() else []


def load_registry(path: Path = REGISTRY_PATH) -> dict:
    return json.loads(path.read_text())


def load_app_providers(path: Path = APP_PROVIDERS_PATH) -> dict[str, dict]:
    """Every provider connected to TraceGrid, as the app's own rules expose it (scripts/export-routing-providers.ts)."""
    return {provider["id"]: provider for provider in json.loads(path.read_text())["providers"]} if path.exists() else {}


def load_generic(path: Path = GENERIC_PATH) -> frozenset[str]:
    return frozenset(word for line in path.read_text().splitlines() if not line.startswith("#") for word in line.split())


GENERIC = load_generic()


def effective_catalog(catalog: dict[str, dict], app: dict[str, dict]) -> tuple[dict[str, dict], dict[str, list[str]]]:
    """The documented catalog narrowed to what TraceGrid exposes. A connected MCP keeps only the documented tools the
    app registers and leaves available; each reviewed REST API joins with its contract's tools. Returns the catalog and,
    per provider, the documented tools the app withholds or blocks."""
    effective = {server: dict(entry) for server, entry in catalog.items()}
    withheld: dict[str, list[str]] = {}
    for provider_id, provider in sorted(app.items()):
        if provider["kind"] == "api":
            effective[provider_id] = {"status": "catalog", "kind": "api", "found": True, "confidence": "high", "tools": [
                {"name": tool["name"], "description": tool["title"], "effect": tool["effect"], "parameters": tool.get("parameters", [])}
                for tool in provider["tools"] if tool["available"]]}
            blocked = [tool["name"] for tool in provider["tools"] if not tool["available"]]
            if blocked:
                withheld[provider_id] = blocked
        elif provider["toolList"] and provider_id in effective:
            available = {tool["name"]: tool for tool in provider["tools"] if tool["available"]}
            entry = effective[provider_id]
            entry["tools"] = [{**tool, "title": available[tool["name"]]["title"]} for tool in entry.get("tools", []) if tool["name"] in available]
            dropped = sorted(set(provider.get("withheld", [])) | {tool["name"] for tool in provider["tools"] if not tool["available"]})
            if dropped:
                withheld[provider_id] = dropped
    return effective, withheld


def word_ok(word: str) -> bool:
    return word in SHORT_OK or bool(WORD_OK.fullmatch(word))


def _in(word: str, group: frozenset[str]) -> bool:
    """Word lists hold base forms, and terms are keyed singular, so "wants" and "ANDs" must fall into them too."""
    return word in group or singular(word) in group


def _filler(word: str) -> bool:
    return any(_in(word, group) for group in (STOP_WORDS, PLUMBING, MODIFIERS, GENERIC_VERBS, GENERIC))


def _plain(word: str) -> bool:
    return any(_in(word, group) for group in (STOP_WORDS, PLUMBING, GENERIC_VERBS))


def ngrams(words: list[str], tier: int, source: str, longest: int = 3, brands: frozenset[str] = frozenset()) -> list[Candidate]:
    """Phrases that do not start or end on a stop word or generic verb, or start on plumbing, keyed singular. A phrase
    needs one distinctive word, so a common word alone or with plumbing ("company name") is never a candidate, and a
    provider's own name never is either."""
    found = []
    for size in range(1, longest + 1):
        for start in range(len(words) - size + 1):
            gram = words[start:start + size]
            if any(_in(word, group) for word in (gram[0], gram[-1]) for group in (STOP_WORDS, GENERIC_VERBS)):
                continue
            if _in(gram[0], PLUMBING) or not all(word_ok(word) for word in gram) or all(_filler(word) for word in gram):
                continue
            if any(word in brands for word in gram):
                continue
            key = " ".join(singular(word) for word in gram)
            found.append(Candidate(key, TIER_MODIFIER if size == 1 and gram[0] in MODIFIERS else tier, source))
    return found


def namespace(tools: list[dict]) -> str | None:
    """A first word most of a server's tool names share, like ``intel_`` or ``regdata_``, which names the provider."""
    firsts = Counter(words[0] for words in (split_identifier(tool["name"]) for tool in tools) if words)
    if len(tools) < 4 or not firsts:
        return None
    word, count = firsts.most_common(1)[0]
    return word if count >= NAMESPACE_SHARE * len(tools) and word not in GENERIC_VERBS else None


def tool_words(name: str, prefix: str | None) -> list[str]:
    words = split_identifier(name)
    return words[1:] if prefix and len(words) > 1 and words[0] == prefix else words


def admin_tool(words: list[str]) -> bool:
    content = [word for word in words if not any(_in(word, group) for group in (GENERIC_VERBS, STOP_WORDS, MODIFIERS))]
    return bool(content) and (_in(content[0], ADMIN_WORDS) or all(_in(word, ADMIN_WORDS) for word in content))


def enum_terms(value: object, brands: frozenset[str] = frozenset()) -> str | None:
    raw = str(value)
    words = split_identifier(raw) if re.search(r"[_.]|[a-z][A-Z]", raw) else tokenize(raw)
    if not words or len(words) > 3 or not all(word_ok(word) for word in words) or all(_filler(word) for word in words):
        return None
    if any(word in brands for word in words):
        return None
    return " ".join(singular(word) for word in words)


def content_words(text: str) -> set[str]:
    return {singular(word) for word in tokenize(text) if not _plain(word) and re.search("[a-z]", word)}


def curated_vocabulary(capabilities: list[Capability]) -> set[str]:
    return content_words(" ".join(" ".join([capability.label, capability.description, *capability.seeds, *capability.paraphrases])
                                  for capability in capabilities))


def brand_words(server: str, name: str, prefix: str | None, vocabulary: set[str]) -> frozenset[str]:
    """The provider's own words: its namespace prefix and the words of its id and name the taxonomy never uses."""
    words = {word for word in split_identifier(server) + tokenize(name)
             if word_ok(word) and not _filler(word) and singular(word) not in vocabulary}
    return frozenset(words | ({prefix} if prefix else set()))


def tool_candidates(server: str, tool: dict, prefix: str | None = None, brands: frozenset[str] = frozenset()) -> list[Candidate]:
    source = f"tool:{server}/{tool['name']}"
    found = ngrams(tool_words(tool["name"], prefix), TIER_NAME, source, brands=brands)
    found += ngrams(tokenize(tool.get("description", "")), TIER_TEXT, source, longest=2, brands=brands)
    for parameter in tool.get("parameters", []):
        found += ngrams(split_identifier(parameter.get("name", "")), TIER_MODIFIER, source, longest=2, brands=brands)
        found += ngrams(tokenize(parameter.get("description", "")), TIER_TEXT, source, longest=2, brands=brands)
        for value in parameter.get("enum", []):
            key = enum_terms(value, brands)
            if key:
                found.append(Candidate(key, TIER_VALUE, source))
    return found


def tool_text(tool: dict) -> list[str]:
    words = tokenize(f"{tool.get('title', '')} {tool.get('description', '')}")
    for parameter in tool.get("parameters", []):
        words += tokenize(parameter.get("description", "")) + tokenize(" ".join(str(value) for value in parameter.get("enum", [])))
    return words


def first_sentence(text: str) -> str:
    """What a provider does; the app's later sentences describe authentication and transport."""
    return re.split(r"(?<=[.!?])\s", text.strip(), maxsplit=1)[0]


def signal_matches(signal: str, word: str) -> bool:
    return " " not in signal and "-" not in signal and stem_matches(signal, word)


def vocabularies(capabilities: list[Capability], registry: dict) -> tuple[dict[str, tuple[set[str], tuple[str, ...]]], set[str]]:
    """Each capability's own words, from the taxonomy and its domain's routing signals only, never from tools."""
    signals = {domain["id"]: tuple(domain["signals"]) for domain in registry["domains"]}
    own = {capability.id: (content_words(" ".join([capability.label, capability.description, *capability.seeds, *capability.paraphrases])),
                           signals.get(capability.domain, ())) for capability in capabilities}
    shared = set().union(*(words for words, _ in own.values()))
    return own, shared


def vocabulary_rating(term: str, capability: str, own: dict[str, tuple[set[str], tuple[str, ...]]], shared: set[str]) -> float | None:
    """None when the term has only plumbing words ("fetch url"): the rater abstains instead of voting 0."""
    words = [word for word in term.split() if not _plain(word)]
    if not words:
        return None
    mine, signals = own[capability]
    hits = sum(1 for word in words if word in mine or any(signal_matches(signal, word) for signal in signals))
    if hits:
        return round(4 * hits / len(words), 2)
    return 1.0 if all(word in shared for word in words) else 0.0


def read_reviews(path: Path = REVIEW_PATH) -> dict[tuple[str, str], list[float]]:
    """Reviewer ratings (0 to 4) from the review sheet, keyed by capability and term."""
    if not path.exists():
        return {}
    ratings: dict[tuple[str, str], list[float]] = {}
    with path.open(newline="") as handle:
        for row in csv.DictReader((line for line in handle if not line.startswith("#")), delimiter="\t"):
            scores = []
            for column in ("rater_1", "rater_2", "rater_3"):
                value = (row.get(column) or "").strip()
                if value:
                    score = float(value)
                    if not 0 <= score <= 4:
                        raise ValueError(f"Review ratings run from 0 to 4; {row['capability']} / {row['term']} has {value}.")
                    scores.append(score)
            if scores:
                ratings[(row["capability"], term_key(row["term"]))] = scores
    return ratings


def doctrine_weights(doctrine: list[dict], known: set[str]) -> dict[str, dict[str, float]]:
    weights: dict[str, dict[str, float]] = defaultdict(dict)
    for item in doctrine:
        unknown = set(item["capabilities"]) - known
        if unknown:
            raise ValueError(f"doctrine.json maps {item['term']!r} to unknown capabilities: {', '.join(sorted(unknown))}.")
        for term in (item["term"], *item.get("aliases", ())):
            key = term_key(term)
            for capability, weight in item["capabilities"].items():
                weights[key][capability] = max(weights[key].get(capability, 0.0), float(weight))
    return weights


def calibration_terms(corpus: dict[str, dict[str, list[str]]], capabilities: list[Capability], doctrine: list[dict]) -> dict[str, dict[str, float]]:
    """Terms learned from the owner-authorized calibration corpus: words and word pairs that recur in one capability's
    generated asks and appear in no other capability's, and vocabulary entries that one capability lists and no other
    capability's asks use. A term people already placed (a curated seed or paraphrase, a doctrinal or anti term) or a
    held-out test phrase is never learned, so calibration only adds vocabulary."""
    ids = {capability.id for capability in capabilities}
    asks, vocabulary = corpus.get("asks", {}), corpus.get("vocabulary", {})
    noise = STOP_WORDS | GENERIC | GENERIC_VERBS | MODIFIERS | PLUMBING
    counts: dict[str, Counter[str]] = defaultdict(Counter)
    for capability_id, texts in sorted(asks.items()):
        if capability_id not in ids:
            continue
        for text in texts:
            words = [singular(word) for word in tokenize(text)]
            kept = [word if word.isalpha() and len(word) >= 3 and word not in noise else "" for word in words]
            grams = {word for word in kept if word} | {f"{first} {second}" for first, second in zip(kept, kept[1:]) if first and second}
            for gram in grams:
                counts[gram][capability_id] += 1
    placed = {term for capability in capabilities for term in (*capability.seeds, *capability.paraphrases, *(term for term, _ in capability.anti))}
    placed |= {term_key(term) for item in doctrine for term in (item["term"], *item.get("aliases", ()))}
    heldout_path = DATA / "eval" / "heldout-paraphrases.json"
    heldout = {term_key(phrase) for phrases in json.loads(heldout_path.read_text())["paraphrases"].values() for phrase in phrases} if heldout_path.exists() else set()
    found: dict[str, dict[str, float]] = {}
    for gram, by_capability in sorted(counts.items()):
        if len(by_capability) != 1 or gram in placed or gram in heldout:
            continue
        capability_id, seen = next(iter(by_capability.items()))
        if seen >= CALIBRATION_MIN_ASKS:
            found[gram] = {capability_id: 4.0 if seen >= CALIBRATION_SEED_ASKS else 3.0}
    spoken = {capability_id: [f" {term_key(text)} " for text in texts] for capability_id, texts in asks.items()}
    listed: dict[str, set[str]] = defaultdict(set)
    for capability_id, terms in vocabulary.items():
        for term in terms:
            if capability_id in ids:
                listed[term_key(term)].add(capability_id)
    for term, owners in sorted(listed.items()):
        words = term.split()
        if len(owners) != 1 or term in placed or term in heldout or not words or all(word in noise for word in words):
            continue
        capability_id = next(iter(owners))
        if any(f" {term} " in text for other, texts in spoken.items() if other != capability_id for text in texts):
            continue
        own = sum(f" {term} " in text for text in spoken.get(capability_id, []))
        found[term] = {capability_id: max(found.get(term, {}).get(capability_id, 0.0), 4.0 if own >= CALIBRATION_MIN_ASKS else 3.0)}
    return found


def documentation_terms(vocabulary: list[dict], capabilities: list[Capability], doctrine: list[dict],
                        calibrated: dict[str, dict[str, float]]) -> dict[str, dict[str, float]]:
    """The reviewed documentation vocabulary as ratings. Like calibration, it only adds words: a term people already placed
    (curated, doctrinal or anti), one the calibration corpus gives another capability, or a held-out test phrase is skipped."""
    ids = {capability.id for capability in capabilities}
    placed = {term for capability in capabilities for term in (*capability.seeds, *capability.paraphrases, *(term for term, _ in capability.anti))}
    placed |= {term_key(term) for item in doctrine for term in (item["term"], *item.get("aliases", ()))}
    heldout_path = DATA / "eval" / "heldout-paraphrases.json"
    heldout = {term_key(phrase) for phrases in json.loads(heldout_path.read_text())["paraphrases"].values() for phrase in phrases} if heldout_path.exists() else set()
    found: dict[str, dict[str, float]] = {}
    for item in vocabulary:
        term, capability_id = term_key(item["term"]), item["capability"]
        if capability_id not in ids or term in placed or term in heldout or set(calibrated.get(term, {})) - {capability_id}:
            continue
        found.setdefault(term, {})[capability_id] = DOCUMENTATION_RATING
    return found


def stable_entries(capabilities: list[Capability], registry: dict, doctrine: list[dict],
                   reviews: dict[tuple[str, str], list[float]], calibrated: dict[str, dict[str, float]] | None = None,
                   documented: dict[str, dict[str, float]] | None = None) -> tuple[list[Entry], list[Entry], list[Entry]]:
    """The routing lexicon's entries, from tool-agnostic sources only (the documentation vocabulary is a frozen, reviewed
    file, not live tool metadata). Returns kept, flagged (curated terms the automatic raters dispute, kept and sent to
    review) and disputed (reviewed terms whose reviewers disagree, not kept)."""
    curated: dict[str, dict[str, float]] = defaultdict(dict)
    for capability in capabilities:
        for term in capability.seeds:
            curated[term][capability.id] = 4.0
        for term in capability.paraphrases:
            curated[term].setdefault(capability.id, 3.0)
    doctrinal = doctrine_weights(doctrine, {capability.id for capability in capabilities})
    calibrated = calibrated or {}
    documented = documented or {}
    presence: dict[str, set[str]] = defaultdict(set)
    for source in (curated, doctrinal, calibrated, documented):
        for term, marks in source.items():
            presence[term].update(marks)
    for capability_id, term in reviews:
        presence[term].add(capability_id)
    own, shared = vocabularies(capabilities, registry)
    total = len(capabilities)
    kept: list[Entry] = []
    flagged: list[Entry] = []
    disputed: list[Entry] = []
    for capability in capabilities:
        terms = {term for term, marks in curated.items() if capability.id in marks}
        terms |= {term for term, marks in doctrinal.items() if capability.id in marks}
        terms |= {term for term, marks in calibrated.items() if capability.id in marks}
        terms |= {term for term, marks in documented.items() if capability.id in marks}
        terms |= {term for (capability_id, term) in reviews if capability_id == capability.id}
        for term in sorted(terms):
            ratings: dict[str, float] = {}
            learned = capability.id in calibrated.get(term, {})
            read = capability.id in documented.get(term, {}) and capability.id not in curated.get(term, {}) and not learned
            if capability.id in curated.get(term, {}) or learned or read:
                rater, rating = ("calibration", calibrated[term][capability.id]) if learned else ("documentation", documented[term][capability.id]) if read \
                    else ("curated", curated[term][capability.id])
                ratings[rater] = rating
                ratings["specificity"] = round(4 * (1 - math.log(max(1, len(presence[term]))) / math.log(total)), 2)
                # Calibration and documentation add words the taxonomy lacks, so the taxonomy's vocabulary rater abstains on them.
                vocabulary = None if learned or read else vocabulary_rating(term, capability.id, own, shared)
                if vocabulary is not None:
                    ratings["vocabulary"] = vocabulary
            elif curated.get(term) and capability.id not in doctrinal.get(term, {}):
                ratings["curated"] = 0.0
            if capability.id in doctrinal.get(term, {}):
                ratings["doctrine"] = doctrinal[term][capability.id]
            for index, score in enumerate(reviews.get((capability.id, term), []), start=1):
                ratings[f"reviewer_{index}"] = score
            sources = [name for name, source in (("seed", curated.get(term, {}).get(capability.id) == 4.0),
                                                 ("paraphrase", curated.get(term, {}).get(capability.id) == 3.0),
                                                 ("doctrine", capability.id in doctrinal.get(term, {})),
                                                 ("calibration corpus", learned), ("documentation", read)) if source]
            entry = Entry(term, capability.id, ratings, sources or ["review"])
            if entry.weight < KEEP_WEIGHT:
                continue
            if entry.stdev <= MAX_STDEV:
                kept.append(entry)
            elif entry.status in ("curated", "doctrine"):
                kept.append(entry)
                flagged.append(entry)
            else:
                disputed.append(entry)
    return kept, flagged, disputed


def _count(words: list[str], phrases: list[tuple[str, ...]]) -> int:
    base = [singular(word) for word in words]
    total = 0
    for phrase in phrases:
        size = len(phrase)
        total += sum(1 for start in range(len(base) - size + 1) if tuple(base[start:start + size]) == phrase)
    return total


def strong_phrases(kept: list[Entry]) -> dict[str, list[tuple[str, ...]]]:
    """Each capability's strong lexicon terms, the vocabulary the profiler reads tools with."""
    phrases: dict[str, list[tuple[str, ...]]] = defaultdict(list)
    for entry in kept:
        if entry.weight >= STRONG:
            phrases[entry.capability].append(tuple(entry.term.split()))
    return phrases


def provider_priors(text: str, phrases: dict[str, list[tuple[str, ...]]], capabilities: list[Capability], domain: str | None) -> dict[str, float]:
    """What a provider serves, read from its own description: capabilities its words name get the full prior; with no
    match, every capability in its registry domain gets a weak one. Nothing here names a tool."""
    words = tokenize(text)
    scores = {capability: _count(words, terms) for capability, terms in phrases.items()}
    best = max(scores.values(), default=0)
    if best:
        return {capability: PROVIDER_PRIOR for capability, score in scores.items() if score >= 0.6 * best}
    described = content_words(text)
    overlap = {capability.id: len(described & content_words(f"{capability.label} {capability.description}")) for capability in capabilities}
    best = max(overlap.values(), default=0)
    if best >= 2:
        return {capability: PROVIDER_PRIOR for capability, score in overlap.items() if score >= 0.6 * best}
    return {capability.id: DOMAIN_PRIOR for capability in capabilities if capability.domain == domain}


FAMILY = re.compile(r"-(?:mcp|api|pages)$")


def provider_texts(catalog: dict[str, dict], registry: dict, app: dict[str, dict]) -> tuple[dict[str, str], dict[str, str]]:
    """Each provider's own description, joined with its siblings' (rival-ads-api with rival-ads-mcp): a REST API often
    describes itself only as the same service. Hyphenated words are also read split ("journalist-database")."""
    servers = {server["id"]: server for server in registry["servers"]}
    own, domains = {}, {}
    for provider_id in set(catalog) | set(app) | set(servers):
        parts = []
        if provider_id in servers:
            parts += [servers[provider_id].get("name", ""), servers[provider_id].get("summary", "")]
            domains[provider_id] = servers[provider_id]["domain"]
        if provider_id in app:
            parts += [app[provider_id]["name"], first_sentence(app[provider_id]["description"])]
        own[provider_id] = " . ".join(part for part in parts if part)
    families: dict[str, list[str]] = defaultdict(list)
    for provider_id in sorted(own):
        families[FAMILY.sub("", provider_id)].append(provider_id)
    texts = {}
    for provider_id in catalog:
        family = families[FAMILY.sub("", provider_id)]
        text = " . ".join(own[member] for member in [provider_id, *[member for member in family if member != provider_id]] if own.get(member))
        split = " ".join(word.replace("-", " ") for word in text.split() if "-" in word)
        texts[provider_id] = f"{text} . {split}" if split else text
        if provider_id not in domains:
            domains.update({provider_id: domains[member] for member in family if member in domains})
    return texts, domains


def profile_tools(catalog: dict[str, dict], capabilities: list[Capability], phrases: dict[str, list[tuple[str, ...]]], registry: dict,
                  app: dict[str, dict] | None = None, pins: dict[str, dict] | None = None) -> dict[str, dict]:
    """Each tool's capabilities, scored from its own name (twice), its description and parameters, and its provider's
    prior. A tool reaches a capability its provider does not serve only when its own name says so, and takes the
    capabilities its own words support. Tools that manage the provider account get none. Deterministic for any tool."""
    texts, domains = provider_texts(catalog, registry, app or {})
    pins = pins or {}
    profiles: dict[str, dict] = {}
    for server, entry in sorted(catalog.items()):
        listed = entry.get("tools", [])
        prefix = namespace(listed)
        pin = pins.get(server, {})
        prior = {capability: PROVIDER_PRIOR for capability in pin["primary"]} if pin.get("primary") else \
            provider_priors(texts.get(server, ""), phrases, capabilities, domains.get(server))
        allowed = set(pin.get("only", ())) or None
        excluded = set(pin.get("exclude", ()))
        tools: dict[str, dict[str, float]] = {}
        admin: list[str] = []
        for tool in listed:
            name_words = tool_words(tool["name"], prefix)
            if admin_tool(name_words):
                admin.append(tool["name"])
                continue
            text_words = tool_text(tool)
            scores: dict[str, float] = {}
            evidence: set[str] = set()
            for capability, terms in phrases.items():
                named = _count(name_words, terms)
                described = _count(text_words, terms)
                if capability in prior or named:
                    scores[capability] = 2 * named + described + prior.get(capability, 0.0)
                if named or described:
                    evidence.add(capability)
            scores = {capability: score for capability, score in scores.items()
                      if capability not in excluded and (allowed is None or capability in allowed)}
            best = max(scores.values(), default=0.0)
            chosen = [capability for capability, score in scores.items() if score >= max(2.0, 0.6 * best)]
            if any(capability in evidence for capability in chosen):
                chosen = [capability for capability in chosen if capability in evidence or capability not in prior]
            chosen = sorted(chosen, key=lambda capability: (-scores[capability], capability))[:2]
            if not chosen:
                fallback = sorted((capability for capability in prior if capability not in excluded and (allowed is None or capability in allowed)),
                                  key=lambda capability: (-prior[capability], capability))[:1]
                scores |= {capability: prior[capability] for capability in fallback}
                chosen = fallback
            tools[tool["name"]] = {capability: round(scores[capability], 2) for capability in chosen}
        primary = sorted(capability for capability, value in prior.items() if value >= PROVIDER_PRIOR)
        mapped = sorted({capability for chosen in tools.values() for capability in chosen} | set(primary))
        profiles[server] = {"status": entry.get("status"), "kind": entry.get("kind", "mcp"), "toolList": bool(listed), "namespace": prefix,
                            "primary": primary, "capabilities": mapped, "tools": tools, "admin": admin}
    return profiles


def capability_tools(profiles: dict[str, dict]) -> dict[str, list[str]]:
    """Each capability's tools, strongest first: the order the Conductor ranks necessity by under the tool cap."""
    found: dict[str, list[tuple[float, str]]] = defaultdict(list)
    for server, profile in sorted(profiles.items()):
        for tool, capabilities in profile["tools"].items():
            for capability, score in capabilities.items():
                found[capability].append((score, f"{server}/{tool}"))
    return {capability: [tool for _, tool in sorted(items, key=lambda item: (-item[0], item[1]))] for capability, items in sorted(found.items())}


def capability_agents(capabilities: list[Capability], registry: dict) -> dict[str, dict[str, list[str]]]:
    domains = {domain["id"]: domain for domain in registry["domains"]}
    return {capability.id: {"primary": list(domains[capability.domain]["primaryAgents"]), "eligible": list(domains[capability.domain]["eligibleAgents"])}
            for capability in capabilities}


def mine_candidates(catalog: dict[str, dict], capabilities: list[Capability], profiles: dict[str, dict], registry: dict,
                    app: dict[str, dict], stable: set[tuple[str, str]], reviews: dict[tuple[str, str], list[float]]) -> tuple[list[Entry], set[str]]:
    """Terms the tools use for their capabilities that the lexicon lacks, rated for the review sheet. They never route
    until two people rate them."""
    names = {server["id"]: server.get("name", "") for server in registry["servers"]} | {provider_id: provider["name"] for provider_id, provider in app.items()}
    known = curated_vocabulary(capabilities)
    by_capability: dict[str, dict[str, list[Candidate]]] = {capability.id: defaultdict(list) for capability in capabilities}
    tool_count: Counter[str] = Counter()
    for server, entry in catalog.items():
        prefix = profiles[server]["namespace"]
        brands = brand_words(server, names.get(server, ""), prefix, known)
        for tool in entry.get("tools", []):
            chosen = profiles[server]["tools"].get(tool["name"], {})
            candidates = tool_candidates(server, tool, prefix, brands) if chosen else []
            for capability in chosen:
                tool_count[capability] += 1
                for candidate in candidates:
                    by_capability[capability][candidate.term].append(candidate)
    presence: dict[str, set[str]] = defaultdict(set)
    for capability, terms in by_capability.items():
        for term in terms:
            presence[term].add(capability)
    plumbing = {term for term, marks in presence.items() if len(marks) >= PLUMBING_SHARE * len(capabilities)}
    curated: dict[str, set[str]] = defaultdict(set)
    for capability in capabilities:
        for term in capability.seeds + capability.paraphrases:
            curated[term].add(capability.id)
    own, shared = vocabularies(capabilities, registry)
    total = len(capabilities)
    entries = []
    for capability in capabilities:
        for term, found in sorted(by_capability[capability.id].items()):
            if term in plumbing or (capability.id, term) in stable or (capability.id, term) in reviews:
                continue
            ratings = {"position": float(max(candidate.tier for candidate in found)),
                       "specificity": round(4 * (1 - math.log(max(1, len(presence[term] | curated.get(term, set())))) / math.log(total)), 2),
                       "support": round(4 * min(1.0, len({candidate.source for candidate in found}) / max(1, min(SUPPORT_TOOLS, tool_count[capability.id]))), 2)}
            vocabulary = vocabulary_rating(term, capability.id, own, shared)
            if vocabulary is not None:
                ratings["vocabulary"] = vocabulary
            if curated.get(term):
                ratings["curated"] = 0.0
            entry = Entry(term, capability.id, ratings, sorted({candidate.source for candidate in found}))
            if entry.weight >= KEEP_WEIGHT:
                entries.append(entry)
    entries.sort(key=lambda entry: (entry.capability, entry.stdev > MAX_STDEV, -entry.weight, entry.term))
    return entries, plumbing


@dataclass
class Build:
    capabilities: list[Capability]
    profiles: dict[str, dict]
    kept: list[Entry]
    candidates: list[Entry]
    plumbing: set[str]
    anti: list[Entry]
    flagged: list[Entry] = field(default_factory=list)
    disputed: list[Entry] = field(default_factory=list)
    safeguards: list[str] = field(default_factory=list)
    standard: str = "current"


def learned_entries(observations: list, capabilities: list[Capability], kept: list[Entry],
                    reviews: dict[tuple[str, str], list[float]]) -> tuple[list[Entry], list[Entry]]:
    """Terms learned from mission runs (see ``learning``): observed entries capped below the trigger threshold, and
    pairs still short of the bars, which go to the review sheet. Reviewed pairs are already in the lexicon."""
    from .learning import OBSERVED_CAP, last_validated, learned_terms
    present = {(entry.capability, entry.term) for entry in kept} | set(reviews)
    confirmed, pending = learned_terms(observations, {capability.id for capability in capabilities})
    # A learned word never overrides a person's decision: doctrine already says where its terms route (or that they route
    # nothing), curated terms belong to their capability, anti terms count against theirs, and held-out phrases stay out
    # so the evaluation stays honest.
    doctrinal = {term_key(term) for item in load_doctrine() for term in (item["term"], *item.get("aliases", ()))}
    curated: dict[str, set[str]] = defaultdict(set)
    anti = {(term, capability.id) for capability in capabilities for term, _ in capability.anti}
    for capability in capabilities:
        for term in capability.seeds + capability.paraphrases:
            curated[term].add(capability.id)
    for entry in kept:
        if entry.status in ("calibrated", "documented"):
            curated[entry.term].add(entry.capability)
    heldout_path = DATA / "eval" / "heldout-paraphrases.json"
    heldout = {term_key(phrase) for phrases in json.loads(heldout_path.read_text())["paraphrases"].values() for phrase in phrases} if heldout_path.exists() else set()

    def allowed(term: str, capability: str) -> bool:
        return term not in doctrinal and term not in heldout and (term, capability) not in anti and not curated.get(term, set()) - {capability}

    confirmed = [item for item in confirmed if allowed(item.term, item.capability)]
    pending = [item for item in pending if allowed(item.term, item.capability)]
    # A validated word keeps the rating it was validated at. If its support dips below the bars it is held at that rating
    # and flagged for review: people's ratings, or a rule it now breaks, drop it, not a shortfall in counts.
    ids = {capability.id for capability in capabilities}
    validated = {(row["capability"], row["term"]): min(OBSERVED_CAP, row["rating"]) for row in last_validated().get("terms", [])}
    current = {(item.capability, item.term) for item in confirmed}
    held = [Entry(term, capability, {"observed": rating}, ["held at the last validated standard"]) for (capability, term), rating in sorted(validated.items())
            if (capability, term) not in current and (capability, term) not in present and capability in ids and allowed(term, capability)]
    observed = [Entry(item.term, item.capability, {"observed": validated.get((item.capability, item.term), item.rating)}, [f"observed in {item.missions} missions"])
                for item in confirmed if (item.capability, item.term) not in present]
    sustained = {(entry.capability, entry.term) for entry in held}
    waiting = [Entry(item.term, item.capability, {"observed": item.rating}, [f"observed in {item.missions} missions"]) for item in pending
               if (item.capability, item.term) not in present and (item.capability, item.term) not in sustained and item.rating >= KEEP_WEIGHT]
    return observed + held, waiting + held


def build(catalog: dict[str, dict], capabilities: list[Capability], reviews: dict[tuple[str, str], list[float]] | None = None,
          registry: dict | None = None, app: dict[str, dict] | None = None, withheld: dict[str, list[str]] | None = None,
          doctrine: list[dict] | None = None, pins: dict[str, dict] | None = None, observations: list | None = None,
          calibration: dict[str, list[str]] | None = None, documentation: list[dict] | None = None) -> Build:
    """``catalog`` is what the tools expose (see ``effective_catalog``); ``withheld`` lists what the app keeps back;
    ``observations`` is the mission-run ledger; ``calibration`` is the calibration corpus and ``documentation`` the
    reviewed documentation vocabulary (by default the saved ones)."""
    reviews = reviews or {}
    registry = registry or load_registry()
    app = app or {}
    doctrine = doctrine if doctrine is not None else load_doctrine()
    calibrated = calibration_terms(load_calibration() if calibration is None else calibration, capabilities, doctrine)
    documented = documentation_terms(load_documentation() if documentation is None else documentation, capabilities, doctrine, calibrated)
    kept, flagged, disputed = stable_entries(capabilities, registry, doctrine, reviews, calibrated, documented)
    from .learning import policy_standard
    standard, safeguards = policy_standard()
    observed, waiting = learned_entries((observations or []) if standard != "frozen" else [], capabilities, kept, reviews)
    kept += observed
    profiles = profile_tools(catalog, capabilities, strong_phrases(kept), registry, app, pins)
    for server, profile in profiles.items():
        profile["withheld"] = sorted((withheld or {}).get(server, []))
    candidates, plumbing = mine_candidates(catalog, capabilities, profiles, registry, app, {(entry.capability, entry.term) for entry in kept}, reviews)
    candidates = sorted(waiting + candidates, key=lambda entry: (entry.capability, entry.status != "observed", entry.stdev > MAX_STDEV, -entry.weight, entry.term))
    kept.sort(key=lambda entry: (entry.capability, -entry.weight, entry.term))
    anti = [Entry(term, capability.id, {"curated": weight}, ["anti"]) for capability in capabilities for term, weight in capability.anti]
    return Build(capabilities, profiles, kept, candidates, plumbing, anti, flagged, disputed, safeguards, standard)


HEADER = ("# GRIDLOCK, the TraceGrid routing lexicon. One row per term and capability, in VADER's lexicon layout: the weight is the mean\n"
          "# of the raters' 0-4 ratings, followed by their standard deviation and the raw ratings. Once two people have\n"
          "# rated a pair, the weight and deviation are theirs. Terms are matching keys (singular words). Every row comes\n"
          "# from curated, doctrinal, calibrated or reviewed sources or the frozen documentation vocabulary, never from live\n"
          "# tool metadata, so tool changes leave it unchanged.\n"
          "# Negative weights count against a capability. Rebuild with: python3 -m mission_router.lexicon build\n")


def format_ratings(ratings: dict[str, float]) -> str:
    return "[" + ", ".join(f"{name}:{score:g}" for name, score in ratings.items()) + "]"


def lexicon_rows(result: Build) -> list[list[str]]:
    return [[entry.term, entry.capability, f"{entry.weight:.2f}", f"{entry.stdev:.2f}", format_ratings(entry.ratings), "; ".join(entry.sources[:3]), entry.status]
            for entry in sorted(result.kept + result.anti, key=lambda entry: (entry.capability, -entry.weight, entry.term))]


def version_of(rows: list[list[str]]) -> str:
    return hashlib.sha256("\n".join("\t".join(row) for row in rows).encode()).hexdigest()[:12]


def write_lexicon(result: Build, path: Path = LEXICON_PATH) -> str:
    rows = lexicon_rows(result)
    version = version_of(rows)
    with path.open("w", newline="") as handle:
        handle.write(HEADER + f"# Version {version}\n")
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["term", "capability", "weight", "stdev", "ratings", "sources", "status"])
        writer.writerows(rows)
    return version


@dataclass(frozen=True)
class LexiconEntry:
    term: str
    capability: str
    weight: float
    status: str = "curated"


def read_lexicon(path: Path = LEXICON_PATH) -> tuple[list[LexiconEntry], str]:
    """Entries and the lexicon version, which routing decisions record."""
    with path.open(newline="") as handle:
        lines = [line for line in handle if not line.startswith("#")]
    rows = list(csv.reader(lines, delimiter="\t"))[1:]
    return [LexiconEntry(row[0], row[1], float(row[2]), row[6]) for row in rows], version_of(rows)


def review_rows(result: Build, reviews: dict[tuple[str, str], list[float]]) -> list[Entry]:
    """Per capability: curated or doctrinal terms the automatic raters dispute, then the strongest tool-mined candidates,
    then curated terms. Every pair that already has ratings stays on the sheet."""
    flagged: dict[str, list[Entry]] = defaultdict(list)
    for entry in result.flagged + result.disputed:
        flagged[entry.capability].append(entry)
    candidates: dict[str, list[Entry]] = defaultdict(list)
    for entry in result.candidates:
        candidates[entry.capability].append(entry)
    curated: dict[str, list[Entry]] = defaultdict(list)
    for entry in result.kept:
        curated[entry.capability].append(entry)
    known = {(entry.capability, entry.term): entry for entry in result.kept + result.candidates + result.disputed}
    share = REVIEW_ROWS // 2
    chosen: list[Entry] = []
    for capability in result.capabilities:
        rows = flagged[capability.id][:share // 2]
        rows += candidates[capability.id][:share]
        seen = {entry.term for entry in rows}
        rows += sorted((entry for entry in curated[capability.id] if entry.term not in seen), key=lambda entry: (-entry.weight, entry.term))[:REVIEW_ROWS - len(rows)]
        seen = {entry.term for entry in rows}
        for (capability_id, term), scores in sorted(reviews.items()):
            if capability_id == capability.id and term not in seen:
                rows.append(known.get((capability_id, term))
                            or Entry(term, capability_id, {f"reviewer_{index}": score for index, score in enumerate(scores, start=1)}))
        chosen.extend(rows)
    return chosen


def write_review_sheet(result: Build, reviews: dict[tuple[str, str], list[float]], path: Path = REVIEW_PATH) -> int:
    disputed = {(entry.capability, entry.term) for entry in result.flagged + result.disputed}
    rows = []
    for entry in review_rows(result, reviews):
        scores = reviews.get((entry.capability, entry.term), [])
        rows.append([entry.capability, entry.term, f"{entry.weight:.2f}", f"{entry.stdev:.2f}", entry.status,
                     "yes" if (entry.capability, entry.term) in disputed or entry.stdev > MAX_STDEV else "no", "; ".join(entry.sources[:3]),
                     *[f"{score:g}" for score in scores], *[""] * (3 - len(scores)), ""])
    with path.open("w", newline="") as handle:
        handle.write("# Rate each term from 0 (unrelated) to 4 (the term alone identifies the capability). Candidates come from tool\n"
                     "# metadata and route only after two reviewers rate them; disputed rows split the automatic raters, so rate those\n"
                     "# first. Up to three reviewers; once two have rated a row, their ratings decide it. Add a row to propose a term.\n")
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["capability", "term", "weight", "stdev", "status", "disputed", "sources", "rater_1", "rater_2", "rater_3", "notes"])
        writer.writerows(rows)
    return len(rows)


@dataclass(frozen=True)
class Gate:
    name: str
    passed: bool
    detail: str


def safeguard_detail(result: Build) -> str:
    from .learning import last_validated
    recorded = last_validated().get("at")
    problems = " ".join(result.safeguards)
    if result.standard == "current":
        return "The code's learning thresholds match the word and methodology policy (data/routing/policy.json) and stay within its limits."
    if result.standard == "last validated":
        return f"A policy change failed review and was not adopted; learning continues under the last validated standard, recorded {recorded}. {problems}"
    if not recorded:
        return f"Nothing new was learned, and with no validated standard yet no learned term routes. {problems}"
    sustained = sum(1 for entry in result.kept if entry.status == "observed")
    return f"Nothing new was learned; GRIDLOCK keeps serving the last validated standard, recorded {recorded} (learned terms: {sustained}). {problems}"


def connected_providers(registry: dict, app: dict[str, dict]) -> list[str]:
    """Every provider TraceGrid connects: the registry's connected MCP servers and the app's reviewed REST APIs."""
    return sorted({server["id"] for server in registry["servers"] if server["status"] == "catalog"} | set(app))


def gates(result: Build, registry: dict, reviews: dict[tuple[str, str], list[float]], review_count: int, gold: dict | None,
          app: dict[str, dict] | None = None, tool_independent: bool = True) -> list[Gate]:
    connected = connected_providers(registry, app or {})
    missing_lists = [server for server in connected if not result.profiles.get(server, {}).get("toolList")]
    unmapped = [f"{server}/{tool}" for server in connected for tool, capabilities in result.profiles.get(server, {}).get("tools", {}).items() if not capabilities]
    counts: dict[str, list[Entry]] = defaultdict(list)
    for entry in result.kept:
        counts[entry.capability].append(entry)
    thin = [capability.id for capability in result.capabilities
            if len(counts[capability.id]) < MIN_TERMS or sum(1 for entry in counts[capability.id] if entry.ratings.get("curated") == 3.0) < MIN_PARAPHRASES]
    domain_of = {capability.id: capability.domain for capability in result.capabilities}
    heavy: dict[str, set[str]] = defaultdict(set)
    for entry in result.kept:
        if entry.weight >= HEAVY:
            heavy[entry.term].add(domain_of[entry.capability])
    crossing = sorted(term for term, domains in heavy.items() if len(domains) > 1)
    rated = sum(1 for key in reviews)
    share = rated / review_count if review_count else 0.0
    results = [
        Gate("Learning safeguards reviewed on this run", result.standard == "current", safeguard_detail(result)),
        Gate("The lexicon is independent of the tool catalog", tool_independent,
             "Rebuilt with no tools at all, the lexicon keeps the same version: tools change only which tools serve a capability."),
        Gate("Every connected tool maps to a capability", not missing_lists and not unmapped,
             f"{len(connected)} connected providers; {len(missing_lists)} without a tool list ({', '.join(missing_lists) or 'none'}); {len(unmapped)} unmapped tools."),
        Gate("Every capability has enough rated terms, including paraphrases", not thin,
             f"At least {MIN_TERMS} kept terms and {MIN_PARAPHRASES} paraphrases each. Short: {', '.join(thin) or 'none'}."),
        Gate("No heavy term spans unrelated domains", not crossing, f"Terms weighted {HEAVY:g} or more in two domains: {', '.join(crossing[:20]) or 'none'}."),
        Gate("Reviewers agree on every kept term", not any(entry.status == "reviewed" and entry.stdev > MAX_STDEV for entry in result.kept),
             f"{len(result.disputed)} reviewed pairs whose reviewers disagree were left out; {len(result.flagged)} curated or doctrinal terms "
             f"the automatic raters dispute are kept and flagged for review."),
        Gate("Owner and analysts have rated the review sheet", share >= REVIEW_TARGET, f"{rated} of {review_count} review rows rated ({share:.0%}; target {REVIEW_TARGET:.0%})."),
    ]
    if gold is None:
        results.append(Gate("Accuracy on real past missions meets the target", False, f"No gold set yet. Add at least {GOLD_MINIMUM} past missions to {GOLD_PATH.relative_to(DATA.parents[1])}."))
    else:
        results.append(Gate("Accuracy on real past missions meets the target", gold["missions"] >= GOLD_MINIMUM and gold["exact"] >= GOLD_TARGET,
                            f"{gold['missions']} missions; exact match {gold['exact']:.0%} (target {GOLD_TARGET:.0%} on at least {GOLD_MINIMUM})."))
    return results


def write_profiles(result: Build, registry: dict, path: Path = PROFILES_PATH) -> None:
    path.write_text(json.dumps({"version": 2, "servers": result.profiles, "capabilityTools": capability_tools(result.profiles),
                                "capabilityAgents": capability_agents(result.capabilities, registry)}, indent=1) + "\n")


def attention(catalog: dict[str, dict], profiles: dict[str, dict]) -> list[str]:
    notes = []
    for server, entry in sorted(catalog.items()):
        flags = []
        if entry.get("status") == "blocked":
            flags.append("blocked in the registry")
        elif not entry.get("tools"):
            flags.append("no public tool list; its tools arrive only when TraceGrid connects" if entry.get("status") == "catalog" else "no public tool list")
        if entry.get("confidence") == "low" and entry.get("tools"):
            flags.append("low-confidence match")
        withheld = profiles.get(server, {}).get("withheld", [])
        if withheld:
            flags.append(f"TraceGrid withholds or blocks {len(withheld)} documented tools ({', '.join(withheld[:6])}{', ...' if len(withheld) > 6 else ''})")
        if flags:
            notes.append(f"- `{server}`: {'; '.join(flags)}. {entry.get('notes', '').strip()[:300]}".rstrip())
    return notes


def write_report(result: Build, version: str, gate_results: list[Gate], catalog: dict[str, dict], review_count: int, doctrine: list[dict],
                 actions: dict, path: Path = REPORT_PATH) -> None:
    counts: dict[str, list[Entry]] = defaultdict(list)
    for entry in result.kept:
        counts[entry.capability].append(entry)
    tools = sum(len(entry.get("tools", [])) for entry in catalog.values())
    admin = sum(len(profile["admin"]) for profile in result.profiles.values())
    withheld = sum(len(profile.get("withheld", [])) for profile in result.profiles.values())
    apis = sorted(server for server, profile in result.profiles.items() if profile.get("kind") == "api")
    by_capability = capability_tools(result.profiles)
    verbs = sum(len(item["verbs"]) for item in actions["classes"].values())
    statuses = Counter(entry.status for entry in result.kept)
    approved = all(gate.passed for gate in gate_results)
    lines = [
        "# GRIDLOCK routing lexicon report", "",
        f"Lexicon version `{version}`. {'Approved for use.' if approved else 'Not approved for use yet: see the gates below.'}", "",
        f"- Capabilities: {len(result.capabilities)}; routing terms: {len(result.kept)} ({', '.join(f'{count} {status}' for status, count in sorted(statuses.items()))}); anti terms: {len(result.anti)}",
        f"- Doctrinal terms: {len(doctrine)} entries with {sum(1 + len(item.get('aliases', [])) for item in doctrine)} forms; action classes: {len(actions['classes'])} with {verbs} verbs",
        f"- Providers profiled: {len(catalog)}, including {len(apis)} reviewed REST APIs from the app's contracts; tools profiled: {tools}",
        f"- Documented tools TraceGrid withholds or blocks, left out: {withheld}; account-management tools left unrouted: {admin}",
        f"- Tool-mined candidate terms awaiting review: {len(result.candidates)}; plumbing terms dropped: {len(result.plumbing)}",
        f"- Review sheet rows: {review_count}",
        f"- Identifier patterns: {', '.join(sorted({item.kind for item in IDENTIFIERS} | {'isbn'}))}", "",
        "## Gates", "", "| Gate | Result | Detail |", "| --- | --- | --- |",
        *[f"| {gate.name} | {'pass' if gate.passed else 'not yet'} | {gate.detail} |" for gate in gate_results], "",
        "## Capabilities", "", "| Capability | Tools now | Terms | Paraphrases | Doctrinal | Strongest tools |", "| --- | --- | --- | --- | --- | --- |",
    ]
    for capability in result.capabilities:
        entries = counts[capability.id]
        lines.append(f"| `{capability.id}` | {len(by_capability.get(capability.id, []))} | {len(entries)} | "
                     f"{sum(1 for entry in entries if entry.ratings.get('curated') == 3.0)} | {sum(1 for entry in entries if 'doctrine' in entry.ratings)} | "
                     f"{', '.join(by_capability.get(capability.id, [])[:3]) or 'none yet'} |")
    lines += ["", "## Providers needing attention", "", *attention(catalog, result.profiles), ""]
    path.write_text("\n".join(lines))


def check_taxonomy(capabilities: list[Capability], registry: dict) -> None:
    domains = {domain["id"] for domain in registry["domains"]}
    wrong = sorted(capability.id for capability in capabilities if capability.domain not in domains)
    if wrong:
        raise ValueError(f"Capabilities name domains the registry does not have: {', '.join(wrong)}.")


def run(write: bool = True) -> dict:
    capabilities = load_capabilities()
    registry = load_registry()
    check_taxonomy(capabilities, registry)
    app = load_app_providers()
    doctrine = load_doctrine()
    actions = load_actions()
    catalog, withheld = effective_catalog(load_catalog(), app)
    reviews = read_reviews()
    from .learning import read_ledger
    observations = read_ledger()
    result = build(catalog, capabilities, reviews, registry, app, withheld, doctrine, load_pins(), observations)
    version = version_of(lexicon_rows(result))
    independent = version_of(lexicon_rows(build({}, capabilities, reviews, registry, {}, {}, doctrine, {}, observations))) == version
    if write:
        write_lexicon(result)
        write_profiles(result, registry)
        review_count = write_review_sheet(result, reviews)
    else:
        review_count = len(review_rows(result, reviews))
    gold = None
    if GOLD_PATH.exists():
        from .evaluate import evaluate_gold
        gold = evaluate_gold(GOLD_PATH)
    gate_results = gates(result, registry, reviews, review_count, gold, app, independent)
    if write:
        write_report(result, version, gate_results, catalog, review_count, doctrine, actions)
    return {"version": version, "capabilities": len(capabilities), "kept": len(result.kept), "candidates": len(result.candidates),
            "plumbing": len(result.plumbing), "reviewRows": review_count,
            "gates": [{"name": gate.name, "passed": gate.passed, "detail": gate.detail} for gate in gate_results]}
