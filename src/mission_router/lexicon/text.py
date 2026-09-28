"""VADER-aligned text rules for routing: tokenizer, negation, degree modifiers and contrast weighting.

Tokenizing and the rule constants follow VADER (Hutto & Gilbert, 2014). Routing departs from VADER in four places:
the negation window stops at sentence punctuation and at a contrast word, so "not X but Y" negates only X; negation
excludes a capability instead of scaling it; words before "but" keep their full weight, because "X but not Y" still
asks for X and in "not X but Y" the negation already drops X; and capital letters and exclamation marks carry no
emphasis, because intake capitals are mostly acronyms such as EDGAR and FBI.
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
    "no", "skip", "exclude", "excluding", "except", "avoid", "omit", "ignore",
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
B_INCR = 0.293
BUT_BEFORE, BUT_AFTER = 1.0, 1.5
DECAY = (1.0, 0.95, 0.9)
SENTENCE_END = re.compile(r"[.;:!?]$")

STOP_WORDS = frozenset("""
a about above after again against all also am an and any are as at be because been before being below between both by
can could did do does doing down during each either else etc few for from further had has have having he her here hers
him his how i if in into is it its itself just me more most my no nor not of off on once only or other our ours out over
own per same she should so some such than that the their theirs them then there these they this those through to too
under until up upon us via very was we were what when where which while who whom why will with within would you your
""".split())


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


def _split(text: str) -> list[tuple[str, bool]]:
    """VADER splits on whitespace only. Routing also splits inside a token at slashes, commas and brackets, because
    tool descriptions write "EOD/intraday" and "(UCDP,". Each word carries whether it ends a sentence."""
    words: list[tuple[str, bool]] = []
    for raw in text.split():
        bare = raw.lower().rstrip(".,;:!?")
        if bare in VARIANTS:
            raw = VARIANTS[bare] + raw[len(bare):]
        pieces = [VARIANTS.get(piece, piece) for piece in (strip_punctuation_if_word(piece).lower() for piece in INNER.split(raw) if piece)]
        pieces = [piece for piece in pieces if piece and not all(char in PUNCTUATION for char in piece)]
        if not pieces and words and SENTENCE_END.search(raw):
            words[-1] = (words[-1][0], True)
        for index, piece in enumerate(pieces):
            words.append((piece, index == len(pieces) - 1 and bool(SENTENCE_END.search(raw))))
    return words


def tokenize(text: str) -> list[str]:
    return [word for word, _ in _split(text)]


@dataclass(frozen=True)
class Token:
    text: str
    factor: float
    negated: bool
    sentence: int = 0


def analyze(text: str) -> list[Token]:
    """Tokens with VADER's degree and contrast factors and the sentence-scoped negation window."""
    split = _split(text)
    words = [word for word, _ in split]
    sentence: list[int] = []
    current = 0
    for _, ends in split:
        sentence.append(current)
        current += ends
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
        doubt = "without" in window and "doubt" in window[window.index("without"):]
        negated = not doubt and any(item in NEGATE or "n't" in item for item in window)
        for distance, item in enumerate(reversed(window)):
            if item in BOOSTERS:
                factor *= 1 + B_INCR * DECAY[distance]
            elif item in DAMPENERS:
                factor *= 1 - B_INCR * DECAY[distance]
        tokens.append(Token(word, factor, negated, sentence[index]))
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
