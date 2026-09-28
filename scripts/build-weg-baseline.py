#!/usr/bin/env python3
"""Build data/reference/weg_baseline.json from the declassified CIA handbook OCR.

The uploaded PDF is image-only. Its Keywords metadata holds the OCR text, one
form-feed per page. This script keeps identification fields (designation,
category, variants, published signatures, recipient names) and the page they
came from. It does not copy delivery quantities, employment steps, or warhead
option lists.
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1] if "__file__" in globals() else Path.cwd()
PDF = Path(os.environ.get("WEG_PDF", "/home/ubuntu/.cursor/projects/workspace/uploads/CIA_WEG_4bf3.pdf"))
OUT = ROOT / "data" / "reference" / "weg_baseline.json"

# PDF page ranges for system cards. Overview and appendix pages are omitted.
SECTIONS = [
    (16, 29, "Main battle tanks"),
    (31, 48, "Light tanks and reconnaissance vehicles"),
    (50, 82, "Armored personnel carriers and infantry fighting vehicles"),
    (84, 91, "Antitank guided missiles"),
    (93, 96, "Short-range ballistic missiles"),
    (98, 107, "Multiple rocket launchers"),
    (110, 129, "Towed field artillery"),
    (132, 139, "Self-propelled field artillery"),
]

SPEC_LABELS = {
    "crew": "crew",
    "crew, troops": "crew",
    "combat weight": "combatWeight",
    "weight": "weight",
    "configuration": "configuration",
    "road speed": "roadSpeed",
    "road range": "roadRange",
    "max frontal armor": "maxFrontalArmor",
    "main armament": "mainArmament",
    "number of tubes": "tubeCount",
    "max range": "maxRange",
    "range, he ammo": "rangeHe",
    "max rate of fire": "rateOfFire",
    "warhead weight": "warheadWeight",
}
RANGE_FIELDS = {"roadRange": "road", "maxRange": "max", "rangeHe": "highExplosive"}
SUPPLIERS = (
    "Austria", "Belgium", "Brazil", "China", "Czechoslovakia", "Egypt", "France",
    "Great Britain", "India", "Israel", "Italy", "North Korea", "Poland", "Romania",
    "South Africa", "South Korea", "Spain", "Sweden", "USSR", "West Germany",
)
COUNTRIES = sorted({
    "Afghanistan", "Algeria", "Angola", "Argentina", "Bahrain", "Bangladesh", "Benin",
    "Bolivia", "Botswana", "Brazil", "Burkina Faso", "Burma", "Burundi", "Cambodia",
    "Cameroon", "Central African Republic", "Chad", "Chile", "China", "Colombia",
    "Congo", "Cuba", "Cyprus", "Ecuador", "Egypt", "El Salvador", "Ethiopia", "Gabon",
    "Ghana", "Guinea", "Guyana", "Honduras", "India", "Indonesia", "Iran", "Iraq",
    "Israel", "Ivory Coast", "Jordan", "Kenya", "Kuwait", "Laos", "Lebanon", "Liberia",
    "Libya", "Madagascar", "Malaysia", "Mali", "Mauritania", "Mexico", "Morocco",
    "Mozambique", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Yemen", "Oman",
    "Pakistan", "Peru", "Philippines", "Qatar", "Saudi Arabia", "Senegal", "Sierra Leone",
    "Singapore", "Somalia", "South Africa", "South Korea", "South Yemen", "Sri Lanka",
    "Sudan", "Syria", "Taiwan", "Tanzania", "Thailand", "Togo", "Tunisia", "Uganda",
    "United Arab Emirates", "Venezuela", "Vietnam", "Zaire", "Zambia", "Zimbabwe",
}, key=len, reverse=True)
BLOCKED = re.compile(r"chem|biol|biological|chemical warhead|scatterable mine", re.I)
TABLE = re.compile(r"1981\s+1982|Recipient\b|^Totals$|^Orders$|^Known$", re.I)


def category_for(page: int) -> str | None:
    for start, end, name in SECTIONS:
        if start <= page <= end:
            return name
    return None


def clean_pages(text: str) -> list[list[str]]:
    pages = []
    for raw in text.split("\f"):
        lines = []
        for line in raw.splitlines():
            line = " ".join(line.split())
            low = line.lower()
            if not line or "declassified" in low or "cia-rdp" in low:
                continue
            if low in {"secret", "secrec", "~ecrec"}:
                continue
            if lines and lines[-1].endswith("-") and line[:1].islower():
                lines[-1] = lines[-1][:-1] + line
            else:
                lines.append(line)
        pages.append(lines)
    return pages


def is_supplier(line: str) -> bool:
    head = line.split(",")[0].strip()
    return head in SUPPLIERS and "," in line


def label_of(line: str) -> tuple[str, str] | None:
    bare = line.strip().rstrip(":").lower()
    if bare in SPEC_LABELS:
        return SPEC_LABELS[bare], ""
    if ":" in line:
        name, value = line.split(":", 1)
        key = SPEC_LABELS.get(name.strip().lower())
        if key:
            return key, value.strip()
    return None


JUNK = re.compile(r"^(?:secret|~?\d+|~+\d*|\d*25x1'?|[niruv~.]+)$", re.I)
SYSTEM_WORD = re.compile(r"\d|/|Tank|Gun|Howitzer|Carrier|Vehicle|Missile|Rocket|Armou?red|Artillery|System|Type|Chieftain|Vickers|Leopard|Scorpion|Fox|Ferret|Cascavel|Urutu|Fuchs|Stormer|Hotspur|Astros|Milan|Spigot", re.I)
OCR_FIXES = {"vuayanta": "Vijayanta", "vickers/ vuayanta": "Vickers/Vijayanta"}
VALUE_SHAPE = {
    "crew": re.compile(r"^[A-Za-z0-9 .()+-]{1,48}$"),
    "combatWeight": re.compile(r"\d[\d,]*\s*kg", re.I),
    "weight": re.compile(r"\d[\d,]*\s*kg", re.I),
    "configuration": re.compile(r"\d"),
    "roadSpeed": re.compile(r"km\s*/\s*h", re.I),
    "roadRange": re.compile(r"km", re.I),
    "maxFrontalArmor": re.compile(r"\d|NA", re.I),
    "mainArmament": re.compile(r"mm|gun|cannon|missile|mortar|\bmg\b", re.I),
    "tubeCount": re.compile(r"\d"),
    "maxRange": re.compile(r"km|meter", re.I),
    "rangeHe": re.compile(r"km|meter", re.I),
    "rateOfFire": re.compile(r"rpm|rd|round|\d", re.I),
    "warheadWeight": re.compile(r"kg", re.I),
}


def tidy_designation(designation: str) -> str:
    parts = designation.replace(",", " ").split()
    while parts and (JUNK.match(parts[0]) or len(parts[0]) == 1):
        parts.pop(0)
    text = re.sub(r"\s+", " ", " ".join(parts)).strip(" -/")
    fixed = OCR_FIXES.get(text.lower())
    if fixed:
        return fixed
    text = re.sub(r"VUayanta", "Vijayanta", text)
    text = re.sub(r"\bAMX-LOP\b", "AMX-10P", text, flags=re.I)
    if len(text) < 4 or not re.search(r"[A-Za-z]", text) or not SYSTEM_WORD.search(text):
        return ""
    if text.split(",")[0] in SUPPLIERS and not re.search(r"\d", text):
        return ""
    return text


def slug(designation: str, page: int, used: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", designation.lower()).strip("-") or f"p{page}"
    key = base
    while key in used:
        key = f"{base}-p{page}"
        if key in used:
            key = f"{key}-{len(used)}"
    used.add(key)
    return key


def variants_of(designation: str, licensees: list[str], note: str) -> list[str]:
    found = [part.strip() for part in re.split(r"/", designation) if part.strip()]
    for line in licensees:
        match = re.search(r"\bas the ([A-Z0-9][A-Z0-9-]{1,20})\b", line)
        if match:
            found.append(match.group(1))
        see = re.search(r"\bsee ([A-Z][A-Za-z0-9 /-]+)", line)
        if see:
            found.append(see.group(1).strip())
    for match in re.finditer(r"\b((?:Type|T|M|AMX|BMP|BTR|BRDM)[ -]?[A-Z0-9][A-Z0-9/-]*)\b", note):
        found.append(match.group(1).replace(" ", ""))
    cleaned = []
    for item in found:
        item = re.sub(r"\s+", " ", item).strip(" .")
        if item and item not in cleaned and not BLOCKED.search(item):
            cleaned.append(item)
    return cleaned[:12]


def recipient(line: str) -> str | None:
    text = re.sub(r"\s*\([A-Za-z]{1,4}\)\s*", " ", line).strip(" .")
    text = re.sub(r"\s+", " ", text)
    for country in COUNTRIES:
        if text == country:
            return country
    return None


def parse_card(lines: list[str], page: int) -> dict | None:
    production = next((index for index, line in enumerate(lines) if line.lower().startswith("production")), None)
    if production is None or production == 0:
        return None
    supplier_at = production - 1
    while supplier_at > 0 and not is_supplier(lines[supplier_at]):
        supplier_at -= 1
    if not is_supplier(lines[supplier_at]):
        return None
    designation = tidy_designation(" ".join(lines[:supplier_at]))
    if not designation or len(designation) > 80 or TABLE.search(designation):
        return None
    if designation.lower().startswith("overview") or "deliveries" in designation.lower():
        return None
    supplier = " ".join(lines[supplier_at:production])
    production_lines: list[str] = []
    licensees: list[str] = []
    signatures: dict[str, str] = {}
    pending: str | None = None
    mode = "production"
    note_lines: list[str] = []
    for line in lines[production:]:
        if TABLE.search(line):
            break
        labeled = label_of(line)
        if labeled:
            mode = "spec"
            key, value = labeled
            if value:
                signatures[key] = value
                pending = None
            else:
                pending = key
            continue
        if pending and mode == "spec":
            if label_of(line) or line.lower().startswith(("production", "licensee")):
                pending = None
            else:
                signatures[pending] = f"{signatures.get(pending, '')} {line}".strip()
                if not line.endswith((",", "to", "-")):
                    pending = None
                continue
        low = line.lower()
        if low.startswith("production"):
            production_lines.append(line.split(":", 1)[-1].strip())
            mode = "production"
            continue
        if low.startswith("licensee"):
            licensees.append(line.split(":", 1)[-1].strip())
            mode = "licensee"
            continue
        if mode == "production" and not label_of(line):
            production_lines.append(line)
            continue
        if mode == "licensee" and not label_of(line):
            licensees.append(line)
            continue
        if mode == "spec":
            mode = "note"
        if mode == "note" and not BLOCKED.search(line) and not re.search(r"warhead option|ammo option", line, re.I):
            note_lines.append(line)
    signatures = {key: re.sub(r"\s+", " ", value).strip(" ,") for key, value in signatures.items() if value.strip()}
    signatures = {
        key: value for key, value in signatures.items()
        if not BLOCKED.search(value) and VALUE_SHAPE[key].search(value) and len(value) <= 80
    }
    if not signatures:
        return None
    note = " ".join(note_lines)
    note = re.sub(r"\s+", " ", note).strip()
    variant_note = ""
    if "variant" in note.lower() and not BLOCKED.search(note):
        variant_note = note[:280]
    ranges = []
    for field, kind in RANGE_FIELDS.items():
        text = signatures.get(field)
        if text:
            ranges.append({"kind": kind, "text": text, "page": page})
    return {
        "designation": designation,
        "category": category_for(page),
        "page": page,
        "supplier": re.sub(r"\s+", " ", supplier).strip(),
        "production": re.sub(r"\s+", " ", " ".join(production_lines)).strip(" ."),
        "licensees": [re.sub(r"\s+", " ", item).strip(" .") for item in licensees if item.strip()],
        "variants": variants_of(designation, licensees, variant_note),
        "signatures": signatures,
        "publishedRanges": ranges,
        "variantNote": variant_note,
        "proliferation": {"recipients": [], "note": "Recipient names are taken from the handbook's 1981-86 delivery table. The handbook states these are minimum receipts, not an order of battle. Quantities are not copied."},
    }


def collect_recipients(lines: list[str], found: list[str]) -> None:
    for line in lines:
        country = recipient(line)
        if country and country not in found:
            found.append(country)


def attach_recipients(card: dict, pages: list[list[str]], index: int) -> None:
    names: list[str] = []
    collect_recipients(pages[index], names)
    for page in pages[index + 1:index + 3]:
        if any(line.lower().startswith("production") for line in page[:8]):
            break
        collect_recipients(page, names)
    card["proliferation"]["recipients"] = names


def main() -> int:
    if not PDF.is_file():
        print(f"PDF not found: {PDF}", file=sys.stderr)
        return 1
    reader = PdfReader(str(PDF))
    pages = clean_pages(str(reader.metadata.get("/Keywords") or ""))
    used: set[str] = set()
    systems = []
    for index, lines in enumerate(pages):
        page = index + 1
        if category_for(page) is None:
            continue
        card = parse_card(lines, page)
        if not card:
            continue
        attach_recipients(card, pages, index)
        card["key"] = slug(card["designation"], page, used)
        card["citation"] = {"registry": "data/reference/weg_baseline.json", "key": card["key"], "page": page}
        systems.append(card)
    document = {
        "registry": "data/reference/weg_baseline.json",
        "source": {
            "title": "Handbook of Major Foreign Weapon Systems Exported to the Third World: 1981-86, Volume II, Ground Forces Equipment",
            "publisher": "Central Intelligence Agency",
            "documentId": "CI 87-10075",
            "date": "November 1987",
            "informationAsOf": "11 August 1987",
            "pages": 148,
            "note": "Declassified in part, sanitized copy approved for release 2012/01/03. Identification data only: designation, category, variants, published signatures, and recipient names, each with a page citation. Historically dated and not a sole source of truth. Cards whose designation line the OCR could not read are omitted; absence from this index is not a finding. Delivery quantities, employment steps, and warhead-option lists are not indexed. Recipient names are minimum 1981-86 receipts, not an order of battle.",
        },
        "categories": [name for _, _, name in SECTIONS],
        "systems": systems,
    }
    def scrub(value):
        if isinstance(value, str):
            return "" if BLOCKED.search(value) else value
        if isinstance(value, list):
            return [item for item in (scrub(item) for item in value) if item not in ("", None, [], {})]
        if isinstance(value, dict):
            return {key: item for key, item in ((key, scrub(item)) for key, item in value.items()) if item not in ("", None, [], {})}
        return value
    document = scrub(document)
    blob = json.dumps(document)
    blocked = list(BLOCKED.finditer(blob))
    if blocked:
        for match in blocked[:12]:
            start = max(0, match.start() - 70)
            print("blocked", match.group(), blob[start:match.end() + 70].replace("\n", " "), file=sys.stderr)
        print("refusing to write an index that still contains a blocked warhead phrase", file=sys.stderr)
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(document, indent=2) + "\n")
    print(f"systems {len(systems)} bytes {OUT.stat().st_size}")
    for system in systems[:8]:
        print(f"  p{system['page']} {system['key']} | {system['designation']} | {system['category']} | {list(system['signatures'])} | {len(system['proliferation']['recipients'])} recipients")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
