"""Validated identifiers that name a capability outright: filer numbers, paper IDs, ISBNs, bill numbers and the like.

Each pattern needs its own context or checksum. A bare 10-digit number is not a CIK; a phone number would match it.
"""
from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Identifier:
    kind: str
    capability: str
    pattern: re.Pattern[str]


def isbn_valid(value: str) -> bool:
    digits = re.sub(r"[\s-]", "", value).upper()
    if len(digits) == 13 and digits.isdigit() and digits.startswith(("978", "979")):
        return sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(digits)) % 10 == 0
    if len(digits) == 10 and digits[:9].isdigit() and (digits[9].isdigit() or digits[9] == "X"):
        total = sum((10 - i) * int(d) for i, d in enumerate(digits[:9])) + (10 if digits[9] == "X" else int(digits[9]))
        return total % 11 == 0
    return False


IDENTIFIERS = (
    Identifier("cik", "corp.filings", re.compile(r"(?i)\bcik\W{0,3}\d{1,10}\b")),
    Identifier("arxiv_id", "research.preprints", re.compile(r"(?i)\barxiv:\s?\d{4}\.\d{4,5}(?:v\d+)?\b")),
    Identifier("doi", "research.citations", re.compile(r"\b10\.\d{4,9}/[^\s\"<>]+")),
    Identifier("pmid", "research.biomedical", re.compile(r"(?i)\bpmid:?\s?\d{6,9}\b")),
    Identifier("ticker", "fin.quotes", re.compile(r"(?<![\w$])\$[A-Z]{1,5}\b")),
    Identifier("bill_number", "policy.legislation", re.compile(r"(?<![\w.])(?:H\.\s?R\.|S\.|H\.\s?Res\.|S\.\s?Res\.)\s?\d{1,5}\b")),
    Identifier("email", "people.contacts", re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")),
    Identifier("linkedin_url", "people.linkedin_actions", re.compile(r"(?i)\blinkedin\.com/(?:in|company)/[\w-]+")),
)
ISBN_CANDIDATE = re.compile(r"(?i)\bisbn(?:-1[03])?:?\s?([\d\s-]{9,17}[\dX])\b|\b(97[89][\d-]{10,14})\b")


def identifier_hits(text: str) -> list[tuple[str, str]]:
    """(kind, capability) for every validated identifier in the text."""
    hits = [(item.kind, item.capability) for item in IDENTIFIERS if item.pattern.search(text)]
    for match in ISBN_CANDIDATE.finditer(text):
        if isbn_valid(match.group(1) or match.group(2)):
            hits.append(("isbn", "books.catalog"))
            break
    return hits


def identifier_spans(text: str) -> list[tuple[str, str, int]]:
    """(kind, capability, position) for every occurrence of a validated identifier, in reading order, so the router can
    tell a negated or delivery address from a research target."""
    spans = [(match.start(), item.kind, item.capability) for item in IDENTIFIERS for match in item.pattern.finditer(text)]
    spans += [(match.start(), "isbn", "books.catalog") for match in ISBN_CANDIDATE.finditer(text) if isbn_valid(match.group(1) or match.group(2))]
    return [(kind, capability, start) for start, kind, capability in sorted(spans)]
