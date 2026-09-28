"""Builds the single Doctrinal References table from the publications used to develop GRIDLOCK.

One JSON table holds every publication. Each row is one PDF, mapped to agents the way a Mission Tool Map
row maps a tool. Military deception and operations security are included as source documents and official
definitions. Planning steps and countermeasure procedures are not transcribed into the table text.

    python3 scripts/build-doctrinal-references.py
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]
UPLOADS = Path("/home/ubuntu/.cursor/projects/workspace/uploads")
OUT_DIR = ROOT / "data" / "reference" / "doctrinal-references"
OUT = ROOT / "data" / "reference" / "doctrinal_references.json"
REGISTRY = "data/reference/doctrinal_references.json"
AGENTS = ["a1", "a2", "a10", "a11"]
BLOCKED = ("deception story", "feints", "planning methodology", "operations security cycle")

# Official scope or definition sentences. The builder refuses to write a row whose sentence is not on that PDF page.
PUBLICATIONS = [
    {
        "key": "dod-dictionary",
        "publicationId": "DOD-DICTIONARY",
        "title": "DoD Dictionary of Military and Associated Terms",
        "edition": "June 2025",
        "source": "DoD_Dictionary_of_Military_and_Associated_Terms__June_2025_921b.pdf",
        "filename": "dod-dictionary-june-2025.pdf",
        "page": 3,
        "scope": "The DoD Dictionary of Military and Associated Terms [short title: DoD Dictionary] sets forth standard United States military (joint doctrine) and associated (policy gap fill) terminology to encompass the joint activity of the Armed Forces of the United States.",
        "capability": "Standard Department of Defense terminology for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
        "definitions": True,
    },
    {
        "key": "jp-2-0",
        "publicationId": "JP-2-0",
        "title": "JP 2-0, Joint Intelligence",
        "edition": "22 October 2013",
        "source": "JP_2-0__Joint_Intelligence_21bd.pdf",
        "filename": "jp-2-0-joint-intelligence.pdf",
        "page": 3,
        "scope": "This publication is the keystone document for joint intelligence.",
        "capability": "Keystone joint intelligence publication for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
    {
        "key": "jp-3-13",
        "publicationId": "JP-3-13",
        "title": "JP 3-13, Information Operations",
        "edition": "27 November 2012, Change 1 of 20 November 2014",
        "source": "JP_3-13__Information_Operations_e6af.pdf",
        "filename": "jp-3-13-information-operations.pdf",
        "page": 2,
        "scope": "This publication provides joint doctrine for the planning, preparation, execution, and assessment of information operations across the range of military operations.",
        "capability": "Information operations publication for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
    {
        "key": "jp-3-13-3",
        "publicationId": "JP-3-13.3",
        "title": "JP 3-13.3, Operations Security",
        "edition": "6 January 2016",
        "source": "JP_3-13_4730.pdf",
        "filename": "jp-3-13-3-operations-security.pdf",
        "page": 3,
        "scope": "This publication provides joint doctrine to plan, execute, and assess operations security within joint operations and activities.",
        "capability": "Operations security publication and its official definition for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
    {
        "key": "jp-3-13-4",
        "publicationId": "JP-3-13.4",
        "title": "JP 3-13.4, Military Deception",
        "edition": "26 January 2012",
        "source": "JP_3-13__1__9347.pdf",
        "filename": "jp-3-13-4-military-deception.pdf",
        "page": 2,
        "scope": "Military deception (MILDEC) is actions executed to deliberately mislead adversary military, paramilitary, or violent extremist organization decision makers, thereby causing the adversary to take specific actions (or inactions) that will contribute to the accomplishment of the friendly mission.",
        "capability": "Military deception publication and its official definition for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
    {
        "key": "dodi-3115-12",
        "publicationId": "DODI-3115.12",
        "title": "DoDI 3115.12, Open Source Intelligence (OSINT)",
        "edition": "24 August 2010, Change 2 of 16 July 2020",
        "source": "DoDI_3115_36b3.pdf",
        "filename": "dodi-3115-12-osint.pdf",
        "page": 1,
        "scope": "Establishes policy, assigns responsibilities, and prescribes procedures for OSINT operations within the Department of Defense",
        "capability": "Open-source intelligence instruction for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
    {
        "key": "dod-osint-strategy",
        "publicationId": "DOD-OSINT-STRATEGY",
        "title": "Department of Defense OSINT Strategy 2024-2028",
        "edition": "23 October 2023",
        "source": "OSINT-Strategy_a791.pdf",
        "filename": "dod-osint-strategy-2024-2028.pdf",
        "page": 1,
        "scope": "OSINT is the premier source of intelligence information for decisionmakers and warfighters.",
        "capability": "Department of Defense open-source intelligence strategy for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent.",
    },
]

DEFINITION_TERMS = {
    "antiterrorism", "counter threat finance", "critical vulnerability", "exploitation", "force protection",
    "hostile intent", "identity intelligence", "imagery", "indicator", "information environment", "intelligence",
    "joint intelligence", "military deception", "military information support operations", "mobilization",
    "open-source intelligence", "operations security", "order of battle", "surveillance", "target audience",
    "target system analysis", "technical intelligence", "threat warning", "tracking", "warning intelligence",
}
ENTRY = re.compile(r"^([A-Za-z][A-Za-z0-9 ,'’()/.&-]{1,90}?) [—–] (.+)$")
HEADER = re.compile(r"^(DoD Dictionary|As of|Terms and Definitions|Preface)\b")


def flat(text: str) -> str:
    return " ".join(text.split())


def definitions(pages: list[str]) -> list[dict]:
    found: dict[str, list] = {}
    current: list | None = None
    for number, page in enumerate(pages, start=1):
        for raw in page.splitlines():
            line = raw.rstrip()
            match = ENTRY.match(line)
            if match and len(match.group(1).split()) <= 8:
                head = match.group(1).strip().lower()
                current = [head, number, match.group(2).strip()]
                if head in DEFINITION_TERMS:
                    found[head] = current
            elif current and current[0] in found and found[current[0]][1] == current[1] and line and not HEADER.match(line):
                if ENTRY.match(line):
                    current = None
                    continue
                found[current[0]][2] += " " + line.strip()
                if len(found[current[0]][2]) > 800:
                    current = None
    rows = []
    for term in sorted(found):
        page, text = found[term][1], flat(found[term][2])
        text = re.sub(r"Terms and Definitions\s+\d+", " ", text)
        text = flat(re.split(r"\s+See also\b", text, maxsplit=1)[0])
        if len(text) > 520:
            text = text[:500].rsplit(" ", 1)[0].rstrip(" ,;") + "."
        rows.append({
            "key": term.replace(" ", "-"),
            "term": term,
            "page": page,
            "text": text,
            "citation": {"registry": REGISTRY, "key": term.replace(" ", "-"), "page": page},
        })
    return rows


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    documents = []
    for item in PUBLICATIONS:
        source = UPLOADS / item["source"]
        if not source.is_file():
            print(f"missing {source}", file=sys.stderr)
            return 1
        pdf = pymupdf.open(source)
        pages = [page.get_text() for page in pdf]
        target = item["page"]
        if target < 1 or target > len(pages) or item["scope"] not in flat(pages[target - 1]):
            print(f"{item['key']}: scope sentence is not on PDF page {target}", file=sys.stderr)
            return 1
        destination = OUT_DIR / item["filename"]
        shutil.copyfile(source, destination)
        digest = hashlib.sha256(destination.read_bytes()).hexdigest()
        row = {
            "key": item["key"],
            "documentId": f"doc_{item['key'].replace('-', '_')}",
            "title": item["title"],
            "publicationId": item["publicationId"],
            "edition": item["edition"],
            "pdf": f"data/reference/doctrinal-references/{item['filename']}",
            "pages": len(pages),
            "sha256": digest,
            "abstractCategory": "REFERENCE_HOLDINGS",
            "agentIds": AGENTS,
            "effect": "read",
            "capability": item["capability"],
            "parameters": "query",
            "renderable": True,
            "scope": {"text": item["scope"], "page": target},
            "citation": {"registry": REGISTRY, "key": item["key"], "page": target},
        }
        if item.get("definitions"):
            terms = definitions(pages)
            missing = DEFINITION_TERMS - {term["term"] for term in terms}
            if missing:
                print("dictionary terms not found: " + ", ".join(sorted(missing)), file=sys.stderr)
                return 1
            for term in terms:
                page_text = flat(pages[term["page"] - 1])
                if term["text"][:80] not in page_text:
                    print(f"definition {term['term']} is not on page {term['page']}", file=sys.stderr)
                    return 1
            row["definitions"] = terms
        documents.append(row)
    table = {
        "table": "Doctrinal References",
        "registry": REGISTRY,
        "version": 1,
        "note": "One table for every publication used to build GRIDLOCK, including operations security and military deception. Each row is one PDF mapped to agents the way the Mission Tool Map maps a tool. Not one table per publication. Pages are PDF page numbers. Generated by scripts/build-doctrinal-references.py. Do not edit by hand.",
        "documents": documents,
    }
    encoded = json.dumps(table, indent=1, ensure_ascii=False) + "\n"
    lowered = encoded.lower()
    blocked = [phrase for phrase in BLOCKED if phrase in lowered]
    if blocked:
        print("refusing to write blocked phrases: " + ", ".join(blocked), file=sys.stderr)
        return 1
    OUT.write_text(encoded)
    print(f"wrote {len(documents)} documents into {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
