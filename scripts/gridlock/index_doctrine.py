"""Indexes U.S. defense and intelligence publications for GRIDLOCK's doctrinal capability layer.

For every doctrinal term in lib/tracegrid/gridlock/doctrinal-capabilities.json it records the publications and pages the
term appears on, a short excerpt, and the DoD Dictionary definition when there is one. A term found in no publication
stops the run: GRIDLOCK only infers intent from terminology the reviewed doctrine uses.

    pip install pymupdf
    python3 scripts/gridlock/index_doctrine.py --sources <folder of PDFs> [--out lib/tracegrid/gridlock/doctrine-index.json]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "lib" / "tracegrid" / "gridlock" / "doctrinal-capabilities.json"
OUT = ROOT / "lib" / "tracegrid" / "gridlock" / "doctrine-index.json"
PER_PUBLICATION = 3
EXCERPT = 110

# Identified by content, so renamed copies of the same file index the same way.
PUBLICATIONS = {
    "DoD Dictionary of Military and Associated Terms": ("DOD-DICTIONARY", "DoD Dictionary of Military and Associated Terms", "June 2025"),
    "Joint Publication 2-0": ("JP-2-0", "JP 2-0, Joint Intelligence", "22 October 2013"),
    "Joint Publication 3-13 Information Operations": ("JP-3-13", "JP 3-13, Information Operations", "27 November 2012, Change 1 of 20 November 2014"),
    "Joint Publication 3-13.3": ("JP-3-13.3", "JP 3-13.3, Operations Security", "6 January 2016"),
    "Joint Publication 3-13.4": ("JP-3-13.4", "JP 3-13.4, Military Deception (excerpt)", "26 January 2012"),
    "NUMBER 3115.12": ("DODI-3115.12", "DoDI 3115.12, Open Source Intelligence (OSINT)", "24 August 2010, Change 2 of 16 July 2020"),
    "OSINT STRATEGY": ("DOD-OSINT-STRATEGY", "Department of Defense OSINT Strategy 2024-2028", "23 October 2023"),
}


def identify(pages: list[str]) -> tuple[str, str, str] | None:
    head = " ".join(" ".join(pages[:4]).split())
    for marker, publication in PUBLICATIONS.items():
        if marker in head and (marker != "Joint Publication 3-13 Information Operations" or "3-13.3" not in head[:400] and "3-13.4" not in head[:400]):
            return publication
    return None


def variants(term: str) -> re.Pattern[str]:
    words = [re.escape(word) for word in term.lower().replace("-", " ").split()]
    last = words[-1]
    if last.endswith("y") and len(last) > 3:
        last = f"(?:{last}|{last[:-1]}ies)"
    else:
        last = f"{last}(?:s|es)?"
    body = r"[\s\-]+".join([*words[:-1], last])
    return re.compile(rf"(?<![a-z0-9]){body}(?![a-z0-9])", re.IGNORECASE)


def excerpt(text: str, match: re.Match[str]) -> str:
    start, end = max(0, match.start() - EXCERPT), min(len(text), match.end() + EXCERPT)
    return ("…" if start else "") + " ".join(text[start:end].split()) + ("…" if end < len(text) else "")


def dictionary_definitions(pages: list[str]) -> dict[str, tuple[int, str]]:
    entry = re.compile(r"^([a-z][a-z0-9 ,'’()/.&-]{1,90}?) [—–] (.+)$")
    found: dict[str, tuple[int, str]] = {}
    current: list | None = None
    for number, page in enumerate(pages, start=1):
        for raw in page.splitlines():
            line = raw.rstrip()
            match = entry.match(line)
            if match and len(match.group(1).split()) <= 8:
                current = [match.group(1).strip().lower(), number, match.group(2).strip()]
                found.setdefault(current[0], (number, current[2]))
            elif current and line and not line.startswith(("DoD Dictionary", "As of")) and current[0] in found and found[current[0]][0] == current[1]:
                current[2] += " " + line.strip()
                if len(current[2]) < 900:
                    found[current[0]] = (current[1], current[2])
    return found


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sources", required=True, type=Path)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    spec = json.loads(SPEC.read_text())
    documents = []
    for path in sorted(args.sources.glob("*.pdf")):
        pages = [page.get_text() for page in fitz.open(path)]
        publication = identify(pages)
        if publication is None:
            print(f"skipped {path.name}: not a recognized publication", file=sys.stderr)
            continue
        documents.append({"id": publication[0], "title": publication[1], "edition": publication[2], "file": path.name,
                          "sha1": hashlib.sha1(path.read_bytes()).hexdigest(), "pages": pages})
    if not documents:
        print("no recognized publications found", file=sys.stderr)
        return 1
    dictionary = next((document for document in documents if document["id"] == "DOD-DICTIONARY"), None)
    definitions = dictionary_definitions(dictionary["pages"]) if dictionary else {}
    terms: dict[str, dict] = {}
    missing = []
    for capability in spec["capabilities"]:
        for item in capability["terms"]:
            term = item["term"]
            pattern = variants(term)
            citations = []
            for document in documents:
                hits = 0
                for number, page in enumerate(document["pages"], start=1):
                    match = pattern.search(page)
                    if match:
                        citations.append({"publication": document["id"], "page": number, "excerpt": excerpt(page, match)})
                        hits += 1
                        if hits >= PER_PUBLICATION:
                            break
            if not citations:
                missing.append(f"{capability['id']}: {term}")
                continue
            entry = {"capability": capability["id"], "citations": citations}
            for key in (term, term.replace("-", " ")):
                if key in definitions:
                    page, text = definitions[key]
                    entry["definition"] = {"publication": "DOD-DICTIONARY", "page": page, "text": " ".join(text.split())[:700]}
                    break
            terms[term] = entry
    if missing:
        print("terms found in no publication:\n  " + "\n  ".join(missing), file=sys.stderr)
        return 1
    index = {
        "version": 1,
        "note": "Generated by scripts/gridlock/index_doctrine.py from the publications listed below. Pages are PDF page numbers. Do not edit by hand.",
        "publications": [{key: document[key] for key in ("id", "title", "edition", "file", "sha1")} | {"pages": len(document["pages"])} for document in documents],
        "terms": dict(sorted(terms.items())),
    }
    args.out.write_text(json.dumps(index, indent=1, ensure_ascii=False) + "\n")
    print(f"indexed {len(terms)} terms from {len(documents)} publications into {args.out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
