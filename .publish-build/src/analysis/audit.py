"""Autonomous data audit for VADER lexicon research.

Reads the twenty files listed in ``data/SOURCES.md`` and writes
``src/analysis/extracted_features.json``.  Does not touch the live TraceGrid
pipeline.  Determinism is preserved by sorting every output list.

Framework categories: neutral, polarization, deception, bias, misinformation,
disinformation, threat_or_defense.
"""

from __future__ import annotations

import csv
import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import (
    ENGLISH_STOP_WORDS,
    CountVectorizer,
    TfidfVectorizer,
)


REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = REPO_ROOT / "data"
OUTPUT = Path(__file__).resolve().parent / "extracted_features.json"

CATEGORIES = [
    "neutral",
    "polarization",
    "deception",
    "bias",
    "misinformation",
    "disinformation",
    "threat_or_defense",
]

CONTRAST = [c for c in CATEGORIES if c != "neutral"]

REQUIRED_FILES = [
    "awesome-fnd/Awesome-Fake-News-Detection-README.md",
    "briansha/NLP-Political-Polarization-README.md",
    "credbank/CREDBANK-data-README.md",
    "fakenewscorpus/news_sample.csv",
    "fakenewscorpus/README.md",
    "fever/fever-README.md",
    "fourshades/FourShadesofLifeSciences-README.md",
    "idiap/golden_truth_dataset-bias.csv",
    "idiap/golden_truth_dataset-factual_reporting.csv",
    "idiap/mbfc.csv",
    "idiap/mbfc_raw.csv",
    "idiap/README.md",
    "mscproject/mscproject-README.md",
    "pheme/source-tweets.jsonl",
    "political-sentiment/political_social_media.csv",
    "rumoureval2019/stance_answer_dev.json",
    "threat-detection/Input.txt",
    "threat-detection/threatWords.yml",
    "vector/news-media-bias-README.md",
    "wesleyan/datasets-README.md",
]

FAKENEWSCORPUS_MAP = {
    "reliable": "neutral",
    "fake": "deception",
    "junksci": "deception",
    "clickbait": "deception",
    "satire": "deception",
    "conspiracy": "disinformation",
    "hate": "polarization",
    "political": "polarization",
    "unreliable": "misinformation",
    "bias": "bias",
    "unknown": None,
    "": None,
}

MBFC_BIAS_MAP = {
    "neutral": "neutral",
    "least biased": "neutral",
    "left-center": "bias",
    "right-center": "bias",
    "left": "polarization",
    "right": "polarization",
    "extreme left": "polarization",
    "extreme right": "polarization",
    "extreme-right": "polarization",
    "far left": "polarization",
    "far right": "polarization",
    "far-right": "polarization",
    "pro-science": "neutral",
    "pseudoscience": "disinformation",
    "conspiracy-pseudoscience": "disinformation",
}

MBFC_FACT_MAP = {
    "very high": "neutral",
    "high": "neutral",
    "mixed": "misinformation",
    "low": "deception",
    "very low": "deception",
}

README_CATEGORY = {
    "vector/news-media-bias-README.md": "bias",
    "wesleyan/datasets-README.md": "polarization",
    "briansha/NLP-Political-Polarization-README.md": "polarization",
    "idiap/README.md": "bias",
    "fakenewscorpus/README.md": "deception",
    "awesome-fnd/Awesome-Fake-News-Detection-README.md": "deception",
    "fourshades/FourShadesofLifeSciences-README.md": "misinformation",
    "credbank/CREDBANK-data-README.md": "misinformation",
    "mscproject/mscproject-README.md": "bias",
    "fever/fever-README.md": "deception",
}

TENTATIVE_VERBS = {
    "alleged", "allegedly", "claims", "claim", "claimed", "reportedly",
    "insists", "insinuates", "insinuated", "suggests", "suggested",
    "purported", "purports", "rumored", "rumoured", "speculate", "speculates",
    "speculated", "asserted", "asserts", "maintains", "maintained",
    "supposedly", "apparently", "seems", "seemed",
}
ASSERTIVE_VERBS = {
    "confirms", "confirmed", "confirm", "announced", "announces", "announce",
    "states", "stated", "reports", "reported", "describes", "described",
    "documents", "documented", "verified", "verify", "verifies", "shows",
    "showed", "proves", "proved", "demonstrates", "demonstrated", "records",
    "recorded", "establishes", "established",
}
COMBATIVE_VERBS = {
    "slams", "slam", "blasts", "blast", "refuses", "refused", "warns", "warned",
    "threatens", "threatened", "vows", "vowed", "denies", "denied", "admits",
    "admitted", "condemns", "condemned", "accuses", "accused", "ridicules",
    "mocks", "mocked", "smears", "smeared",
}
DEFENSE_SEEDS = {
    "military", "deployment", "deploy", "deployed", "battalion", "battalions",
    "sanction", "sanctions", "retaliation", "retaliate", "retaliated",
    "intelligence", "insurgent", "insurgents", "counterterror",
    "counterterrorism", "mobilization", "mobilisation", "arsenal", "stockpile",
    "warhead", "warheads", "missile", "missiles", "airstrike", "airstrikes",
    "drone", "drones", "naval", "cyberattack", "cyber", "defense", "defence",
    "doctrine", "strategic", "tactical", "coalition", "operations",
    "operation", "offensive", "peacekeeping", "commander", "general", "troops",
    "artillery", "brigade", "regiment", "invasion", "invade", "invaded",
    "occupation", "occupy", "occupied", "combatant", "hostilities",
}
SUPERLATIVE_TOKENS = {
    "best", "worst", "most", "biggest", "smallest", "never", "always",
    "shocking", "unbelievable", "amazing", "incredible", "insane",
    "unprecedented", "outrageous",
}
CURIOSITY_STARTERS = [
    "this is what", "you won't believe", "you wont believe", "here is what",
    "here's what", "here s what", "what happens next", "wait until",
    "you have to see", "you need to see", "watch what happens", "she was",
    "he was", "they didn't", "they did not", "no one saw", "nobody saw",
]
SECOND_PERSON = {"you", "your", "yours", "you're", "youre", "you've", "youve"}


URL_RE = re.compile(r"https?://\S+|t\.co/\S+")
HTML_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")


def clean(text: str) -> str:
    text = URL_RE.sub(" ", text)
    text = HTML_RE.sub(" ", text)
    text = text.replace("&amp;", "&").replace("&nbsp;", " ")
    return WS_RE.sub(" ", text).strip()


def load_source_meta() -> list[dict]:
    meta = []
    for rel in sorted(REQUIRED_FILES):
        path = DATA_ROOT / rel
        if not path.is_file():
            raise SystemExit(f"missing required file: {rel}")
        raw = path.read_bytes()
        meta.append({
            "path": f"data/{rel}",
            "bytes": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(),
        })
    return meta


def ingest_records() -> list[dict]:
    records: list[dict] = []
    counts_by_source: dict[str, int] = defaultdict(int)

    def add(source: str, category: str, text: str) -> None:
        cleaned = clean(text)
        if not cleaned:
            return
        if category is None:
            return
        records.append({"source": source, "category": category, "text": cleaned})
        counts_by_source[source] += 1

    # FakeNewsCorpus news_sample.csv
    with (DATA_ROOT / "fakenewscorpus/news_sample.csv").open(
        encoding="utf-8", errors="replace", newline=""
    ) as fh:
        for row in csv.DictReader(fh):
            label = (row.get("type") or "").strip().lower()
            category = FAKENEWSCORPUS_MAP.get(label)
            if category is None:
                continue
            for field in ("title", "content", "meta_description"):
                text = row.get(field) or ""
                if len(text) > 4000:
                    text = text[:4000]
                add(f"fakenewscorpus/news_sample.csv[{field}]", category, text)

    # political_social_media.csv
    with (DATA_ROOT / "political-sentiment/political_social_media.csv").open(
        encoding="utf-8", errors="replace", newline=""
    ) as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            bias = (row.get("bias") or "").strip().lower()
            category = "polarization" if bias == "partisan" else "neutral" if bias == "neutral" else None
            if category is None:
                continue
            for field in ("text", "message"):
                text = row.get(field) or ""
                add(f"political-sentiment/political_social_media.csv[{field}]", category, text)

    # idiap mbfc.csv
    with (DATA_ROOT / "idiap/mbfc.csv").open(
        encoding="utf-8", errors="replace", newline=""
    ) as fh:
        for row in csv.DictReader(fh):
            bias = (row.get("bias") or "").strip().lower()
            factual = (row.get("factual_reporting") or "").strip().lower()
            category = categorize_mbfc(bias, factual)
            if category is None:
                continue
            source = row.get("source") or ""
            passage = f"outlet {source} rated bias {bias} factual reporting {factual}"
            add("idiap/mbfc.csv", category, passage)

    # idiap mbfc_raw.csv
    with (DATA_ROOT / "idiap/mbfc_raw.csv").open(
        encoding="utf-8", errors="replace", newline=""
    ) as fh:
        for row in csv.DictReader(fh):
            bias = (row.get("bias") or "").strip().lower()
            factual = (row.get("factual_reporting") or "").strip().lower()
            category = categorize_mbfc(bias, factual)
            if category is None:
                continue
            source = row.get("source") or ""
            country = row.get("country") or ""
            press = row.get("press_freedom") or ""
            media_type = row.get("media_type") or ""
            passage = (
                f"outlet {source} in {country} is a {media_type} rated bias {bias} "
                f"factual reporting {factual} press freedom {press}"
            )
            add("idiap/mbfc_raw.csv", category, passage)

    # idiap golden_truth_dataset-bias.csv
    with (DATA_ROOT / "idiap/golden_truth_dataset-bias.csv").open(
        encoding="utf-8", errors="replace", newline=""
    ) as fh:
        for row in csv.DictReader(fh):
            label = float((row.get("reliability_label") or "0").strip() or 0)
            category = "neutral" if label >= 0.5 else "bias"
            domain = row.get("domain") or ""
            passage = f"outlet {domain} reliability label {label:.2f}"
            add("idiap/golden_truth_dataset-bias.csv", category, passage)

    # idiap golden_truth_dataset-factual_reporting.csv
    with (
        DATA_ROOT / "idiap/golden_truth_dataset-factual_reporting.csv"
    ).open(encoding="utf-8", errors="replace", newline="") as fh:
        for row in csv.DictReader(fh):
            label = float((row.get("reliability_label") or "0").strip() or 0)
            category = "neutral" if label >= 0.5 else "deception"
            domain = row.get("domain") or ""
            passage = f"outlet {domain} factual reporting label {label:.2f}"
            add(
                "idiap/golden_truth_dataset-factual_reporting.csv",
                category,
                passage,
            )

    # rumoureval2019 stance_answer_dev.json
    stance_data = json.loads(
        (DATA_ROOT / "rumoureval2019/stance_answer_dev.json").read_text(
            encoding="utf-8"
        )
    )
    stance_map = {
        "support": "neutral",
        "comment": "neutral",
        "deny": "deception",
        "query": "misinformation",
    }
    for subtask, entries in stance_data.items():
        if not isinstance(entries, dict):
            continue
        for tweet_id, stance in entries.items():
            category = stance_map.get(str(stance).lower())
            if category is None:
                continue
            passage = f"stance {stance} for tweet {tweet_id} in {subtask}"
            add("rumoureval2019/stance_answer_dev.json", category, passage)

    # threat-detection threatWords.yml
    for line in (DATA_ROOT / "threat-detection/threatWords.yml").read_text(
        encoding="utf-8"
    ).splitlines():
        if ":" not in line:
            continue
        word, _, _ = line.partition(":")
        word = word.strip()
        if not word:
            continue
        add(
            "threat-detection/threatWords.yml",
            "threat_or_defense",
            f"threat vocabulary entry {word}",
        )

    # threat-detection Input.txt
    for para in re.split(r"\n\s*\n", (
        DATA_ROOT / "threat-detection/Input.txt"
    ).read_text(encoding="utf-8", errors="replace")):
        for line in para.splitlines():
            add("threat-detection/Input.txt", "threat_or_defense", line)

    # PHEME source-tweets.jsonl
    with (DATA_ROOT / "pheme/source-tweets.jsonl").open(
        encoding="utf-8", errors="replace"
    ) as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            obj = json.loads(line)
            label = obj.get("label")
            category = (
                "misinformation" if label == "rumours" else "neutral" if label == "non-rumours" else None
            )
            if category is None:
                continue
            add("pheme/source-tweets.jsonl", category, obj.get("text") or "")

    # Methodology READMEs
    for rel, category in README_CATEGORY.items():
        path = DATA_ROOT / rel
        content = path.read_text(encoding="utf-8", errors="replace")
        stripped = HTML_RE.sub(" ", content)
        stripped = re.sub(r"```.*?```", " ", stripped, flags=re.DOTALL)
        for para in re.split(r"\n\s*\n", stripped):
            add(f"{rel}", category, para)

    if not records:
        raise SystemExit("no records were ingested")
    for cat in CATEGORIES:
        if not any(r["category"] == cat for r in records):
            raise SystemExit(f"no passages for category {cat}")
    return records


def categorize_mbfc(bias: str, factual: str) -> str | None:
    if "conspiracy" in bias or "pseudoscience" in bias:
        return "disinformation"
    if bias in MBFC_BIAS_MAP:
        return MBFC_BIAS_MAP[bias]
    if factual in MBFC_FACT_MAP:
        return MBFC_FACT_MAP[factual]
    return None


def stylometry(passage: str) -> dict:
    tokens = re.findall(r"[A-Za-z'0-9]+", passage)
    total_tokens = len(tokens) or 1
    lower = passage.lower()
    stats = {
        "tokens": len(tokens),
        "exclamation_rate": passage.count("!") / total_tokens,
        "question_rate": passage.count("?") / total_tokens,
        "allcaps_rate": sum(1 for t in tokens if len(t) > 2 and t.isupper()) / total_tokens,
        "superlative_rate": sum(1 for t in tokens if t.lower() in SUPERLATIVE_TOKENS) / total_tokens,
        "second_person_rate": sum(1 for t in tokens if t.lower() in SECOND_PERSON) / total_tokens,
        "leading_number": bool(re.match(r"\s*\d", passage)),
        "curiosity_starter": any(lower.startswith(start) for start in CURIOSITY_STARTERS),
    }
    return stats


def frame_counts(passage: str) -> dict:
    tokens = [t.lower() for t in re.findall(r"[A-Za-z']+", passage)]
    return {
        "tokens": len(tokens),
        "tentative_hits": sum(1 for t in tokens if t in TENTATIVE_VERBS),
        "assertive_hits": sum(1 for t in tokens if t in ASSERTIVE_VERBS),
        "combative_hits": sum(1 for t in tokens if t in COMBATIVE_VERBS),
        "defense_hits": sum(1 for t in tokens if t in DEFENSE_SEEDS),
    }


def threat_vocabulary() -> set[str]:
    vocab: set[str] = set()
    for line in (DATA_ROOT / "threat-detection/threatWords.yml").read_text(
        encoding="utf-8"
    ).splitlines():
        if ":" not in line:
            continue
        word, _, _ = line.partition(":")
        word = word.strip().lower()
        if word and " " not in word:
            vocab.add(word)
    return vocab


def summarize_stylometry(passages: list[str]) -> dict:
    if not passages:
        return {"passages": 0}
    stats = [stylometry(p) for p in passages]
    keys = [
        "exclamation_rate", "question_rate", "allcaps_rate", "superlative_rate",
        "second_person_rate",
    ]
    summary = {"passages": len(passages)}
    for key in keys:
        values = np.array([s[key] for s in stats], dtype=float)
        summary[key] = {
            "mean": float(round(values.mean(), 6)),
            "std": float(round(values.std(), 6)),
            "max": float(round(values.max(), 6)),
        }
    summary["leading_number_share"] = round(sum(1 for s in stats if s["leading_number"]) / len(stats), 6)
    summary["curiosity_starter_share"] = round(sum(1 for s in stats if s["curiosity_starter"]) / len(stats), 6)
    return summary


def summarize_framing(passages: list[str], threat_lex: set[str]) -> dict:
    if not passages:
        return {"tentative": 0, "assertive": 0}
    tentative = 0
    assertive = 0
    combative = 0
    defense = 0
    threat_hits = 0
    threat_words_seen: Counter[str] = Counter()
    tokens_seen = 0
    for p in passages:
        f = frame_counts(p)
        tentative += f["tentative_hits"]
        assertive += f["assertive_hits"]
        combative += f["combative_hits"]
        defense += f["defense_hits"]
        tokens_seen += f["tokens"]
        lower_tokens = [t.lower() for t in re.findall(r"[A-Za-z']+", p)]
        for tok in lower_tokens:
            if tok in threat_lex:
                threat_hits += 1
                threat_words_seen[tok] += 1
    per_thousand = (lambda n: round((n / tokens_seen) * 1000, 4)) if tokens_seen else (lambda n: 0.0)
    return {
        "tokens": tokens_seen,
        "tentative_hits": tentative,
        "assertive_hits": assertive,
        "combative_hits": combative,
        "defense_hits": defense,
        "threat_lexicon_hits": threat_hits,
        "tentative_per_1000": per_thousand(tentative),
        "assertive_per_1000": per_thousand(assertive),
        "combative_per_1000": per_thousand(combative),
        "defense_per_1000": per_thousand(defense),
        "threat_per_1000": per_thousand(threat_hits),
        "tentative_vs_assertive_ratio": round(
            (tentative + 0.5) / (assertive + 0.5), 4
        ),
        "top_threat_tokens": [
            {"token": tok, "hits": hits}
            for tok, hits in sorted(threat_words_seen.most_common(20))
        ],
    }


def build_tfidf_top_terms(
    docs_by_category: dict[str, list[str]],
) -> tuple[TfidfVectorizer, dict[str, list[dict]]]:
    all_docs: list[str] = []
    category_ranges: list[tuple[str, int, int]] = []
    for cat in CATEGORIES:
        start = len(all_docs)
        all_docs.extend(docs_by_category.get(cat, []))
        category_ranges.append((cat, start, len(all_docs)))
    stopwords = list(ENGLISH_STOP_WORDS)
    vectorizer = TfidfVectorizer(
        ngram_range=(1, 3),
        min_df=5,
        max_df=0.6,
        stop_words=stopwords,
        sublinear_tf=True,
        lowercase=True,
        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z']{2,}\b",
    )
    tfidf = vectorizer.fit_transform(all_docs)
    vocab = np.array(vectorizer.get_feature_names_out())
    top_terms: dict[str, list[dict]] = {}
    for cat, start, stop in category_ranges:
        if stop <= start:
            top_terms[cat] = []
            continue
        submatrix = tfidf[start:stop]
        means = np.asarray(submatrix.mean(axis=0)).ravel()
        idx = np.argsort(-means)[:60]
        top_terms[cat] = [
            {"term": str(vocab[i]), "mean_tfidf": float(round(means[i], 6))}
            for i in idx if means[i] > 0
        ]
    return vectorizer, top_terms


def build_log_odds(
    docs_by_category: dict[str, list[str]],
    vocab: list[str],
) -> dict[str, list[dict]]:
    counter = CountVectorizer(
        vocabulary=vocab,
        ngram_range=(1, 3),
        lowercase=True,
        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z']{2,}\b",
    )
    per_cat_counts: dict[str, np.ndarray] = {}
    background = np.zeros(len(vocab), dtype=np.float64)
    for cat in CATEGORIES:
        docs = docs_by_category.get(cat, [])
        if not docs:
            per_cat_counts[cat] = np.zeros(len(vocab), dtype=np.float64)
            continue
        matrix = counter.transform(docs)
        counts = np.asarray(matrix.sum(axis=0)).ravel().astype(np.float64)
        per_cat_counts[cat] = counts
        background += counts

    alpha = 0.01
    prior = background * alpha + 1e-9
    prior_total = float(prior.sum())
    contrast: dict[str, list[dict]] = {}
    neutral_counts = per_cat_counts["neutral"]
    neutral_total = float(neutral_counts.sum())
    for cat in CONTRAST:
        cat_counts = per_cat_counts[cat]
        cat_total = float(cat_counts.sum())
        if cat_total == 0 or neutral_total == 0:
            contrast[cat] = []
            continue
        y_i_k = cat_counts + prior
        y_i_l = neutral_counts + prior
        n_k = cat_total + prior_total
        n_l = neutral_total + prior_total
        omega_k = y_i_k / (n_k - y_i_k)
        omega_l = y_i_l / (n_l - y_i_l)
        with np.errstate(divide="ignore", invalid="ignore"):
            delta = np.log(omega_k) - np.log(omega_l)
        variance = 1.0 / (cat_counts + prior) + 1.0 / (neutral_counts + prior)
        z_scores = delta / np.sqrt(variance)
        mask = (cat_counts >= 5) | (neutral_counts >= 5)
        z_scores = np.where(mask, z_scores, 0.0)
        top_idx = np.argsort(-z_scores)[:60]
        contrast[cat] = [
            {
                "term": vocab[i],
                "z_score": float(round(z_scores[i], 4)),
                "count_category": int(cat_counts[i]),
                "count_neutral": int(neutral_counts[i]),
            }
            for i in top_idx if z_scores[i] > 0
        ]
    return contrast


def main() -> int:
    started = datetime.now(timezone.utc).isoformat()
    sources = load_source_meta()
    records = ingest_records()
    threat_lex = threat_vocabulary()
    docs_by_category: dict[str, list[str]] = {cat: [] for cat in CATEGORIES}
    for record in records:
        docs_by_category[record["category"]].append(record["text"])

    corpus_stats = {
        "total_passages": len(records),
        "unique_files": len(sources),
        "passages_by_category": {
            cat: len(docs_by_category[cat]) for cat in CATEGORIES
        },
    }

    _, top_terms = build_tfidf_top_terms(docs_by_category)
    joined_vocab = sorted({item["term"] for terms in top_terms.values() for item in terms})
    contrast = build_log_odds(docs_by_category, joined_vocab) if joined_vocab else {c: [] for c in CONTRAST}

    categories_output: dict[str, dict] = {}
    for cat in CATEGORIES:
        docs = docs_by_category[cat]
        categories_output[cat] = {
            "passage_count": len(docs),
            "top_tfidf_terms": sorted(
                top_terms.get(cat, []),
                key=lambda item: (-item["mean_tfidf"], item["term"]),
            ),
            "stylometry": summarize_stylometry(docs),
            "framing_and_domain_vocabulary": summarize_framing(docs, threat_lex),
        }

    variations = {
        cat: sorted(
            contrast.get(cat, []),
            key=lambda item: (-item["z_score"], item["term"]),
        )
        for cat in CONTRAST
    }

    output = {
        "run_metadata": {
            "generated_at": started,
            "script": "src/analysis/audit.py",
            "python": sys.version.split(" ")[0],
            "categories": CATEGORIES,
        },
        "sources": sources,
        "corpus_stats": corpus_stats,
        "categories": categories_output,
        "variations_vs_neutral": variations,
    }

    OUTPUT.write_text(
        json.dumps(output, indent=2, sort_keys=False, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {OUTPUT} with {len(records)} passages across {len(sources)} files")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
