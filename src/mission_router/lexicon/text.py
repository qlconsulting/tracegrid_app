"""VADER-aligned text rules for routing: tokenizer, negation, degree modifiers and contrast weighting.

Tokenizing and the rule constants follow VADER (Hutto & Gilbert, 2014). Routing departs from VADER in these places:
negation excludes a capability instead of scaling it; words before "but" keep their full weight, because "X but not Y"
still asks for X and in "not X but Y" the negation already drops X; capital letters and exclamation marks carry no
emphasis, because intake capitals are mostly acronyms such as EDGAR and FBI; and negation has a scope instead of
VADER's three-token look-back. A request ("don't", "not", "never", "no", "without", "skip", "exclude" and the like)
covers the words after it up to ``REACH`` tokens; a negated auxiliary ("isn't", "doesn't", "can't"), which mostly
describes, keeps VADER's three. Either stops early at the end of a sentence, at a contrast word ("but", "whereas",
"while"), and where a comma or "and" opens a new clause ("Skip EDGAR, pull court dockets"). A colon right after an
exclusion carries it into the list that follows when the words before the colon only introduce a list ("Exclude these
sources: sanctions lists, court records"), not into an explanation ("Don't bother with social media: the client wants
court records"). "rather than X" and "instead of X" exclude X; a retraction verb given as a command ("drop the dockets",
"scrap that") excludes its object. Some negation words do not negate: a double negative ("don't forget the filings"), a
check for absence ("confirm there are no sanctions"), an idiom ("not only X but also Y", "not many", "not limited to"),
a negation that describes someone else ("tankers that disregard sanctions", "outlets that never disclose"), "nothing
except X", which asks for X, and a term that starts with a negation word ("no strike list"). Abbreviations such as
U.S., e.g., et al., St. and No. 2 do not end a sentence.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

PUNCTUATION = frozenset("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~")

# VADER's negation words, without "despite", "rarely" and "seldom", which do not exclude a tool. Routing adds the
# verbs owners use to rule a source out.
NEGATE = frozenset({
    "aint", "arent", "cannot", "cant", "couldnt", "darent", "didnt", "doesnt", "ain't", "aren't", "can't", "couldn't",
    "daren't", "didn't", "doesn't", "dont", "hadnt", "hasnt", "havent", "isnt", "mightnt", "mustnt", "neither", "don't",
    "hadn't", "hasn't", "haven't", "isn't", "mightn't", "mustn't", "neednt", "needn't", "never", "none", "nope", "nor",
    "not", "nothing", "nowhere", "oughtnt", "shant", "shouldnt", "uhuh", "wasnt", "werent", "oughtn't", "shan't",
    "shouldn't", "uh-uh", "wasn't", "weren't", "without", "wont", "wouldnt", "won't", "wouldn't",
    "no", "skip", "exclude", "excluding", "except", "avoid", "omit", "ignore", "disregard",
})
# VADER's booster increments (profanity omitted) plus the words owners use to stress a need.
BOOSTERS = frozenset({
    "absolutely", "amazingly", "awfully", "completely", "considerable", "considerably", "decidedly", "deeply",
    "enormous", "enormously", "entirely", "especially", "exceptional", "exceptionally", "extreme", "extremely",
    "fabulously", "fully", "greatly", "highly", "hugely", "incredible", "incredibly", "intensely", "major", "majorly",
    "more", "most", "particularly", "purely", "quite", "really", "remarkably", "so", "substantially", "thoroughly",
    "total", "totally", "tremendous", "tremendously", "unbelievably", "unusually", "utter", "utterly", "very",
    "primarily", "mainly", "mostly", "only", "must", "focus", "focused", "specifically",
})
# VADER's single-word decrements plus the words owners use to soften a need.
DAMPENERS = frozenset({
    "almost", "barely", "hardly", "kinda", "kindof", "kind-of", "less", "little", "marginal", "marginally",
    "occasional", "occasionally", "partly", "scarce", "scarcely", "slight", "slightly", "somewhat", "sorta", "sortof",
    "sort-of", "optionally", "possibly", "maybe", "perhaps",
})
CONTRAST = frozenset({"but", "however", "although"})
# Contrast words that also end a negation, and conjunctions that open a reason or condition clause ("Do not publish
# yet because the court records are sealed"). VADER's three keep their degree role above; these only bound a negation.
NEGATION_STOPS = CONTRAST | {"though", "whereas", "while", "whilst", "because", "unless", "until", "since"}
B_INCR = 0.293
BUT_BEFORE, BUT_AFTER = 1.0, 1.5
DECAY = (1.0, 0.95, 0.9)
SENTENCE_END = re.compile(r"[.;:!?]$")
# How many tokens after a negation word it can cover. VADER looks back three; owners write "Do not pull any of the SEC
# filings" (the term starts five tokens after "not"). Six covers the measured negations (see tests/test_integrity.py)
# and the clause and contrast stops keep it from reaching the next request.
REACH = 6
# A colon right after an exclusion introduces a list that the exclusion keeps covering, item by item, when the words
# between the negation and the colon only introduce a list ("Exclude the following sources: ..."). Any other colon
# explains ("Don't bother with social media: the client wants court records").
LIST_REACH = 12
LIST_INTRODUCERS = frozenset({"the", "following", "these", "those", "this", "source", "sources", "item", "items", "list", "lists", "kind",
                              "kinds", "type", "types", "outlet", "outlets", "site", "sites", "category", "categories", "of", "any", "all",
                              "anything", "from", "below", "listed", "data", "use", "include", "pull", "cite", "rely", "on", "consult",
                              "touch", "search"})
# A negation written as an auxiliary ("isn't", "wasn't", "doesn't", "can't") mostly describes ("check whether the
# director isn't also listed on the OFAC sanctions list"), so it keeps VADER's three-token scope. "Don't", "do not",
# "never", "no", "without" and the verbs owners use to rule a source out ask for something and reach REACH tokens.
AUXILIARY_REACH = 3
REQUESTS = frozenset({"don't", "dont", "not", "never", "no", "none", "nothing", "nowhere", "without", "skip", "exclude", "excluding",
                      "except", "avoid", "omit", "ignore", "disregard", "nope", "nor", "neither"})
# A negation led by a verb describes someone else, rather than asking, right after one of these words ("tankers that
# disregard sanctions", "outlets that never disclose", "people who don't vote") or within three words after a relative
# pronoun, unless "you", "we" or "I" comes right before it or a request frames it ("make sure they avoid social media").
DESCRIPTIVE = frozenset({"that", "which", "who", "whom", "whose", "they", "he", "she", "people", "everyone", "nobody", "someone",
                         "anyone"})
RELATIVES = frozenset({"that", "which", "who", "whom", "whose"})
ADDRESSEES = frozenset({"you", "we", "i"})
FRAMES = frozenset({"sure", "ensure", "ask", "tell", "have", "let", "make", "want", "need", "remind", "instruct", "require"})
# Before "except", these mean "only" ("use nothing except police reports"), so what follows is asked for.
ONLY = frozenset({"nothing", "none", "nobody", "nowhere", "neither"})
# Two-word negations: the object after "than" or "of" is excluded.
NEGATING_PAIRS = frozenset({("rather", "than"), ("instead", "of")})
# A command that withdraws an earlier request ("drop the dockets"). Only an imperative with a determiner after it
# counts, so "prices drop", "airdrop" and "drop shipping" never exclude.
RETRACTIONS = frozenset({"drop", "scrap", "ditch", "nix", "cancel", "forget"})
RETRACTION_CUES = frozenset({"please", "pls", "just", "and", "then", "also", "so", "now", "actually", "instead", "simply",
                             "but", "lets", "let's"})
DETERMINERS = frozenset({"the", "that", "those", "this", "these", "it", "them", "all", "any", "every", "my", "our", "your",
                         "his", "her", "their"})
# A negation word followed by one of these is a double negative and asks for the object ("don't forget the filings").
REVERSALS = frozenset({"forget", "forgetting", "miss", "missing", "overlook", "neglect", "skip", "ignore", "omit",
                       "exclude", "drop", "avoid", "leave", "fail", "disregard", "lose"})
# A check for absence keeps its object: "confirm there are no sanctions designations" asks for a sanctions check.
CHECKS = frozenset({"confirm", "confirms", "verify", "verifies", "check", "checks", "determine", "establish", "ascertain",
                    "see", "double-check", "validate", "test"})
ABSENCE = frozenset({"no", "none", "nothing", "never"})
BE_HAVE = frozenset({"is", "are", "was", "were", "be", "been", "has", "have", "had", "exist", "exists", "existed"})
# Idioms that start with a negation word but negate nothing, among them a "not" that describes rather than rules out
# ("not many outlets covered ...", "not clear who owns ...", "including but not limited to ...").
IDIOMS = frozenset({("not", "only"), ("not", "just"), ("not", "merely"), ("no", "later"), ("no", "sooner"), ("no", "matter"),
                    ("no", "doubt"), ("no", "less")} | {("not", word) for word in (
    "simply", "least", "yet", "necessarily", "sure", "quite", "exactly", "entirely", "always", "limited", "clear", "many",
    "much", "all", "every", "everyone", "everything", "since", "surprisingly", "unlike", "until", "long", "far", "enough",
    "likely", "unlikely", "certain", "obvious", "often", "now", "so", "too", "very", "really", "available", "applicable")})
# Words that open a clause after a comma or "and": a command verb, a subject pronoun, or a finite verb in the segment.
CLAUSE_VERBS = frozenset("""
pull get find check use search look track monitor map review read skip ignore exclude avoid send run give make list
identify confirm verify focus include collect gather compile summarize assess analyze report flag watch keep scrape
transcribe translate drop forget cancel tell show write draft build create pick grab fetch locate trace dig scan follow
""".split())
SUBJECTS = frozenset({"i", "we", "you", "they", "he", "she", "it", "lets", "let's"})
AUXILIARIES = frozenset("""
is are was were be been being am has have had will would can could should must may might shall do does did it's that's
there's they're we're you're i'm he's she's we'll you'll they'll i'll isn't aren't wasn't weren't
""".split())
CLAUSE_CONJUNCTIONS = frozenset({"and", "or", "then", "so", "plus"})
LEADERS = CLAUSE_CONJUNCTIONS | {"also", "just", "please", "pls"}
# Abbreviations: some never end a sentence ("e.g."), "No." does only before a number, and the rest (U.S., St., Inc.,
# et al., initials) end one only when a capitalized sentence opener follows.
INTRODUCERS = frozenset({"e.g.", "eg.", "i.e.", "ie.", "cf.", "viz.", "vs.", "v.", "approx.", "appx.", "ca.", "esp.", "incl.",
                         "w.r.t."})
ABBREVIATIONS = frozenset("""
u.s. u.k. u.n. e.u. u.s.a. st. mt. ft. dr. mr. mrs. ms. prof. gen. col. lt. sgt. capt. cpt. maj. adm. cmdr. gov. sen.
rep. pres. hon. rev. jr. sr. inc. ltd. co. corp. llc. plc. dept. univ. fig. vol. pp. para. art. ch. al. etc. jan. feb.
mar. apr. jun. jul. aug. sep. sept. oct. nov. dec.
""".split())
DOTTED = re.compile(r"(?:[a-z]\.){2,}")
INITIAL = re.compile(r"[a-z]\.")
DASHES = frozenset({"-", "--", "–", "—"})

STOP_WORDS = frozenset("""
a about above after again against all also am an and any are as at be because been before being below between both by
can could did do does doing down during each either else etc few for from further had has have having he her here hers
him his how i if in into is it its itself just me more most my no nor not of off on once only or other our ours out over
own per same she should so some such than that the their theirs them then there these they this those through to too
under until up upon us via very was we were what when where which while who whom why will with within would you your
""".split())
# A capitalized word from this set after an abbreviation starts a new sentence ("... the U.S. The filings ...").
OPENERS = STOP_WORDS | NEGATE | CLAUSE_VERBS | frozenset("please pls next finally now however although whereas actually instead note".split())


def strip_punctuation_if_word(token: str) -> str:
    """VADER's rule: strip leading and trailing punctuation unless that leaves two characters or fewer."""
    start, end = 0, len(token)
    while start < end and token[start] in PUNCTUATION:
        start += 1
    while end > start and token[end - 1] in PUNCTUATION:
        end -= 1
    stripped = token[start:end]
    return token if len(stripped) <= 2 else stripped


INNER = re.compile(r"[/,;()\[\]{}\"|]+")
INNER_KEEP = re.compile(r"([/,;()\[\]{}\"|]+)")
# Spellings and shorthand people type, mapped to the form the lexicon uses: British spellings, abbreviations, texting.
VARIANTS = {
    "organisation": "organization", "organisations": "organizations", "organise": "organize", "analyse": "analyze", "analysed": "analyzed",
    "analysing": "analyzing", "defence": "defense", "offence": "offense", "licence": "license", "programme": "program", "programmes": "programs",
    "centre": "center", "centres": "centers", "catalogue": "catalog", "behaviour": "behavior", "colour": "color", "colours": "colors",
    "favour": "favor", "labour": "labor", "rumour": "rumor", "rumours": "rumors", "honour": "honor", "neighbourhood": "neighborhood",
    "judgement": "judgment", "travelling": "traveling", "modelling": "modeling", "cancelled": "canceled", "licencing": "licensing",
    "govt": "government", "gov't": "government", "intl": "international", "int'l": "international", "info": "information", "intel": "intelligence",
    "pics": "pictures", "pic": "picture", "vids": "videos", "vid": "video", "exec": "executive", "execs": "executives", "biz": "business",
    "mgmt": "management", "dept": "department", "ppl": "people", "msg": "message", "msgs": "messages", "pls": "please", "plz": "please",
    "thru": "through", "w/o": "without", "b/c": "because", "abt": "about", "yr": "year", "yrs": "years", "wk": "week", "wks": "weeks",
    "e-mail": "email", "e-mails": "emails", "factcheck": "fact-check", "factchecking": "fact-checking", "tik-tok": "tiktok", "you-tube": "youtube",
    "linkdin": "linkedin", "whatsap": "whatsapp", "insta": "instagram", "convo": "conversation", "convos": "conversations", "approx": "approximately",
}


@dataclass
class Piece:
    word: str
    end: str | None  # "hard" (. ; ! ?), "colon", or None
    raw: int  # the whitespace token it came from
    comma: bool = False  # a comma or dash follows it


def _abbreviation(raw: str, following: str | None, previous: str | None) -> bool:
    """True when the period that ends ``raw`` belongs to an abbreviation rather than ending the sentence."""
    if following is None:
        return False
    word = raw.lower().lstrip("([{\"'")
    after = following.lstrip("([{\"'")
    if not after:
        return False
    opener = after[:1].isupper() and after.lower().rstrip(".,;:!?\"')]") in OPENERS
    if word in INTRODUCERS:
        return True
    if word in ("no.", "nos."):
        return after[:1].isdigit() or after[:1] == "#"
    if word == "al.":
        return previous is not None and previous.lower() == "et" and not opener
    if word in ABBREVIATIONS or DOTTED.fullmatch(word) or INITIAL.fullmatch(word):
        return not opener
    return False


def _end(raw: str, following: str | None, previous: str | None) -> str | None:
    if not SENTENCE_END.search(raw):
        return None
    if raw.endswith(":"):
        return "colon"
    return None if raw.endswith(".") and _abbreviation(raw, following, previous) else "hard"


def _split(text: str) -> list[Piece]:
    """VADER splits on whitespace only. Routing also splits inside a token at slashes, commas and brackets, because
    tool descriptions write "EOD/intraday" and "(UCDP,". Each word carries whether it ends a sentence (an abbreviation's
    period does not), the whitespace token it came from, and whether a comma or dash follows it."""
    raws = text.split()
    words: list[Piece] = []
    for position, original in enumerate(raws):
        raw = original
        bare = raw.lower().rstrip(".,;:!?")
        if bare in VARIANTS:
            raw = VARIANTS[bare] + raw[len(bare):]
        end = _end(original, raws[position + 1] if position + 1 < len(raws) else None, raws[position - 1] if position else None)
        if all(char in DASHES for char in original):
            if words:
                words[-1].comma = True
            continue
        segments = INNER_KEEP.split(raw)
        pieces: list[list] = []
        for index in range(0, len(segments), 2):
            separator = segments[index + 1] if index + 1 < len(segments) else ""
            part = segments[index]
            if part:
                lowered = strip_punctuation_if_word(part).lower()
                piece = VARIANTS.get(lowered, lowered)
                if piece and not all(char in PUNCTUATION for char in piece):
                    pieces.append([piece, False])
            if "," in separator:
                if pieces:
                    pieces[-1][1] = True
                elif words:
                    words[-1].comma = True
        if not pieces and words and end:
            words[-1].end = end
        for index, (piece, comma) in enumerate(pieces):
            words.append(Piece(piece, end if index == len(pieces) - 1 else None, position, comma))
    return words


def tokenize(text: str) -> list[str]:
    return [piece.word for piece in _split(text)]


@dataclass(frozen=True)
class Token:
    text: str
    factor: float
    negated: bool
    sentence: int = 0
    # The sentence counted at hard stops only (. ; ! ?): a colon introduces, it does not end a statement.
    unit: int = 0
    # The whitespace token the word came from, so character positions (identifiers, hosts) map to tokens.
    raw: int = 0
    # The word opens a new clause after a comma, dash or "and" ("Skip EDGAR, pull court dockets").
    clause: bool = False


def _opens_clause(words: list[str], sentence: list[int], split: list[Piece], index: int, verbs: frozenset[str]) -> bool:
    """Whether the words from ``index`` start a clause: a command verb or a subject first, or a finite verb before the
    next comma. A bare noun phrase is a list item instead ("Skip EDGAR, PACER and OpenCorporates")."""
    position = index
    while position < len(words) and sentence[position] == sentence[index] and words[position] in LEADERS:
        position += 1
    if position >= len(words) or sentence[position] != sentence[index]:
        return False
    if words[position] in verbs or words[position] in SUBJECTS:
        return True
    while position < len(words) and sentence[position] == sentence[index]:
        if words[position] in AUXILIARIES:
            return True
        if split[position].comma:
            break
        position += 1
    return False


def _imperative(words: list[str], sentence: list[int], clause: list[bool], index: int) -> bool:
    """A command position: the start of a sentence or clause, after a cue ("just drop"), or after "we can"."""
    if index == 0 or sentence[index - 1] != sentence[index] or clause[index] or words[index - 1] in RETRACTION_CUES:
        return True
    return index >= 2 and sentence[index - 2] == sentence[index] and words[index - 2] in {"we", "you", "i"} \
        and words[index - 1] in {"can", "could", "should", "will", "must", "might", "may"}


def _checked(words: list[str], sentence: list[int], clause: list[bool], index: int) -> bool:
    """Whether a verb of checking governs the clause that ends at ``index`` ("confirm there are no ...")."""
    position = index - 1
    while position >= 0 and index - position <= 10:
        if sentence[position] != sentence[index] or words[position] in NEGATION_STOPS:
            return False
        if words[position] in CHECKS or (words[position] == "out" and position and words[position - 1] == "find"):
            return True
        if clause[position]:
            return False
        position -= 1
    return False


def _described(words: list[str], sentence: list[int], index: int) -> bool:
    """Whether the negation at ``index`` describes someone else rather than asking ("tankers that disregard sanctions",
    "outlets that never disclose", "people who don't vote")."""
    word = words[index]
    if word not in {"skip", "ignore", "avoid", "exclude", "omit", "disregard", "never", "don't", "dont", "not"}:
        return False
    subject = index - 2 if word == "not" and index >= 1 and words[index - 1] in {"do", "does", "did"} else index - 1
    if word == "not" and subject == index - 1:
        return False
    before = [words[back] for back in range(max(0, subject - 2), subject + 1) if back >= 0 and sentence[back] == sentence[index]]
    if not before or any(item in FRAMES for item in before):
        return False
    return before[-1] in DESCRIPTIVE or (before[-1] not in ADDRESSEES and any(item in RELATIVES for item in before))


def _negators(words: list[str], sentence: list[int], clause: list[bool], phrases: frozenset[tuple[str, ...]]) -> list[int]:
    """Positions whose negation applies to the words after them, with the words that look negative but are not."""
    keys = [singular(word) for word in words]
    found: list[int] = []
    shielded: set[int] = set()

    def following(index: int) -> str | None:
        return words[index + 1] if index + 1 < len(words) and sentence[index + 1] == sentence[index] else None

    for index, word in enumerate(words):
        if index in shielded:
            continue
        if index and sentence[index - 1] == sentence[index] and (words[index - 1], word) in NEGATING_PAIRS:
            found.append(index)
            continue
        after = following(index)
        retraction = word in RETRACTIONS and after in DETERMINERS and _imperative(words, sentence, clause, index)
        if not (word in NEGATE or "n't" in word or retraction):
            continue
        if (word, after) in IDIOMS or any(keys[index:index + len(phrase)] == list(phrase) for phrase in phrases if phrase[0] == keys[index]):
            continue
        if word == "without" and "doubt" in words[index + 1:index + 3]:
            continue
        if _described(words, sentence, index):
            continue
        if word == "except" and any(sentence[back] == sentence[index] and words[back] in ONLY for back in range(max(0, index - 6), index)):
            continue
        if word in ONLY and after in {"except", "but", "besides", "save", "other"}:
            continue
        if word in ("not", "never") or "n't" in word or word in ("dont", "doesnt", "didnt", "cant", "cannot", "wont"):
            reversal = index + 2 if after == "to" else index + 1
            if reversal < len(words) and sentence[reversal] == sentence[index] and words[reversal] in REVERSALS:
                shielded.add(reversal)
                continue
        if word in ABSENCE and index and sentence[index - 1] == sentence[index] and words[index - 1] in BE_HAVE \
                and _checked(words, sentence, clause, index):
            continue
        found.append(index)
    return found


def analyze(text: str, verbs: frozenset[str] = CLAUSE_VERBS, phrases: frozenset[tuple[str, ...]] = frozenset()) -> list[Token]:
    """Tokens with VADER's degree and contrast factors and the scoped negation. ``verbs`` are the command verbs that open
    a clause after a comma; ``phrases`` are terms that start with a negation word ("no strike list")."""
    split = _split(text)
    words = [piece.word for piece in split]
    count = len(words)
    sentence: list[int] = []
    unit: list[int] = []
    current = whole = 0
    for piece in split:
        sentence.append(current)
        unit.append(whole)
        current += piece.end is not None
        whole += piece.end == "hard"
    clause = [False] * count
    for index in range(1, count):
        if sentence[index] == sentence[index - 1] and (split[index - 1].comma or words[index] in CLAUSE_CONJUNCTIONS) \
                and _opens_clause(words, sentence, split, index, verbs):
            clause[index] = True
    negated = [False] * count
    for start in _negators(words, sentence, clause, phrases):
        request = words[start] in REQUESTS or words[start - 1:start + 1] == ["rather", "than"] or words[start - 1:start + 1] == ["instead", "of"] \
            or words[start] in RETRACTIONS
        last, listing, position = start + (REACH if request else AUXILIARY_REACH), False, start + 1
        while position < count:
            if sentence[position] != sentence[position - 1]:
                if split[position - 1].end != "colon" or listing or position - 1 > last or _opens_clause(words, sentence, split, position, verbs) \
                        or not all(words[between] in LIST_INTRODUCERS for between in range(start + 1, position)):
                    break
                listing, last = True, position + LIST_REACH - 1
            if words[position] in NEGATION_STOPS or clause[position] or position > last:
                break
            negated[position] = True
            position += 1
    first_contrast: dict[int, int] = {}
    for index, word in enumerate(words):
        if word == "but":
            first_contrast.setdefault(sentence[index], index)
    tokens: list[Token] = []
    for index, word in enumerate(words):
        factor = 1.0
        pivot = first_contrast.get(sentence[index])
        if pivot is not None and index != pivot:
            factor *= BUT_BEFORE if index < pivot else BUT_AFTER
        window: list[str] = []
        for back in range(index - 1, max(-1, index - 4), -1):
            if sentence[back] != sentence[index] or words[back] in CONTRAST:
                break
            window.insert(0, words[back])
        for distance, item in enumerate(reversed(window)):
            if item in BOOSTERS:
                factor *= 1 + B_INCR * DECAY[distance]
            elif item in DAMPENERS:
                factor *= 1 - B_INCR * DECAY[distance]
        tokens.append(Token(word, factor, negated[index], sentence[index], unit[index], split[index].raw, clause[index]))
    return tokens


CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")


def split_identifier(name: str) -> list[str]:
    """``get_conflictEvents`` becomes ``["get", "conflict", "events"]``."""
    words: list[str] = []
    for part in re.split(r"[_\-.\s/:]+", name):
        words.extend(piece.lower() for piece in CAMEL.split(part) if piece)
    return words


# Words the suffix rules would merge with another word ("news" with "new") or mangle ("series" to "sery").
IRREGULAR = {
    "news": "news", "series": "series", "species": "species", "bias": "bias", "alias": "alias", "aliases": "alias",
    "atlas": "atlas", "canvas": "canvas", "lens": "lens", "means": "means", "thesis": "thesis", "theses": "thesis",
    "analyses": "analysis", "crises": "crisis", "indices": "index", "indexes": "index", "cookies": "cookie",
    "movies": "movie", "politics": "politics", "economics": "economics", "logistics": "logistics", "ethics": "ethics",
}


def singular(word: str) -> str:
    """A matching key, not grammar: both the lexicon and intake words pass through it."""
    if word in IRREGULAR:
        return IRREGULAR[word]
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def term_key(term: str) -> str:
    return " ".join(singular(word) for word in tokenize(term))


IRREGULAR_VERBS = {
    "find": ("found",), "get": ("got", "gotten"), "make": ("made",), "write": ("wrote", "written"), "build": ("built",),
    "read": ("read",), "keep": ("kept",), "dig": ("dug",), "seek": ("sought",), "bring": ("brought",), "take": ("took", "taken"),
    "give": ("gave", "given"), "send": ("sent",), "understand": ("understood",), "sweep": ("swept",), "go": ("went", "gone"),
    "stay": ("stayed",), "run": ("ran",), "draw": ("drew", "drawn"), "hold": ("held",), "spider": ("spidered",),
}
DOUBLES = re.compile(r"[^aeiou]*[aeiou][^aeiouwxy]")


def verb_forms(lemma: str) -> set[str]:
    """A verb's inflections: search, searches, searched, searching; map, mapped; verify, verified; find, found."""
    forms = {lemma}
    if lemma.endswith("e"):
        forms |= {f"{lemma}s", f"{lemma}d", f"{lemma[:-1]}ing"}
    elif lemma.endswith(("s", "sh", "ch", "x", "z")):
        forms |= {f"{lemma}es", f"{lemma}ed", f"{lemma}ing"}
    elif lemma.endswith("y") and len(lemma) > 2 and lemma[-2] not in "aeiou":
        forms |= {f"{lemma[:-1]}ies", f"{lemma[:-1]}ied", f"{lemma}ing"}
    else:
        forms |= {f"{lemma}s", f"{lemma}ed", f"{lemma}ing"}
    if DOUBLES.fullmatch(lemma):
        forms |= {f"{lemma}{lemma[-1]}ed", f"{lemma}{lemma[-1]}ing"}
    return forms | set(IRREGULAR_VERBS.get(lemma, ()))


LETTERS = "abcdefghijklmnopqrstuvwxyz-"


def edits1(word: str) -> set[str]:
    """Every string one deletion, transposition, substitution or insertion away (Damerau-Levenshtein distance 1)."""
    splits = [(word[:index], word[index:]) for index in range(len(word) + 1)]
    deletes = {left + right[1:] for left, right in splits if right}
    transposes = {left + right[1] + right[0] + right[2:] for left, right in splits if len(right) > 1}
    replaces = {left + letter + right[1:] for left, right in splits if right for letter in LETTERS}
    inserts = {left + letter + right for left, right in splits for letter in LETTERS}
    return deletes | transposes | replaces | inserts


def correction(word: str, vocabulary: frozenset[str], known: frozenset[str]) -> str | None:
    """The lexicon word a typo stands for, when exactly one is a single edit away. Words of fewer than five letters
    and words already known (lexicon, stop words, common words, places) are never changed."""
    if len(word) < 5 or word in known or word in vocabulary or not word.isalpha():
        return None
    candidates = {candidate for candidate in edits1(word) if len(candidate) >= 5 and candidate in vocabulary}
    return next(iter(candidates)) if len(candidates) == 1 else None


STEM_SUFFIXES = frozenset("""
s es d ed ing ings ion ions ation ations ist ists ism al ally ical ically ic ics ies y ly ity ility ive ives ory ary er ers or
ors ment ments cy e le ate ated ure ship t ts en ry ue ial ian ians ence ency
""".split()) | {""}


def stem_matches(signal: str, word: str) -> bool:
    """A single-word routing signal against one word. Short signals match whole words or a plural, so "sec" never
    matches "second"; longer ones match the stem plus a common suffix, so "sanction" matches "sanctions" but "court"
    does not match "courteous"."""
    for form in {word, singular(word)}:
        if len(signal) <= 4:
            if form in (signal, f"{signal}s"):
                return True
        elif form.startswith(signal) and form[len(signal):] in STEM_SUFFIXES:
            return True
    return False


def normalize_term(term: str) -> str:
    return " ".join(tokenize(term))
