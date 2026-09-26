"""LexC-Gen style seed lexicon translation utility.

Given a baseline concept and a source lexicon in English, produce candidate
low-resource lexemes with a confidence score.  If ``LEXCGEN_LLM_KEY`` is set
the module posts translation prompts; otherwise it uses a small, explicitly
curated GATITOS-style crib that keeps the sandbox deterministic and offline.
The crib is not authoritative — it is a stand-in that lets the pipeline exercise
every downstream step without a live LLM.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Iterable, Optional

from .lexcgen_ctg import LLM_ENV_KEY, LLM_ENV_MODEL, LLM_ENV_URL
from .schema import BASELINE_CONCEPTS, BilingualAlignment


# Small GATITOS-style crib.  Each concept maps to explicit (language, lexeme,
# confidence) triples.  Confidence is 1.0 when the mapping is a direct
# dictionary translation and lower when it is a semantic near-neighbour.
GATITOS_CRIB: dict[str, list[tuple[str, str, float]]] = {
    "sentiment_positive": [
        ("jav", "seneng", 0.95),
        ("sun", "bungah", 0.95),
        ("ban", "demen", 0.90),
        ("ind", "senang", 0.98),
        ("hau", "daɗi", 0.95),
        ("swa", "furaha", 0.95),
        ("yor", "ayọ̀", 0.95),
        ("amh", "ደስታ", 0.95),
        ("wol", "bees", 0.85),
        ("sme", "liegga", 0.90),
        ("fin", "iloinen", 0.95),
        ("est", "rõõmus", 0.95),
        ("mhr", "куанем", 0.90),
        ("tur", "mutlu", 0.95),
        ("kal", "nuannaartuq", 0.90),
    ],
    "sentiment_negative": [
        ("jav", "sedih", 0.95),
        ("sun", "sedih", 0.95),
        ("ban", "sedih", 0.90),
        ("ind", "sedih", 0.98),
        ("hau", "baƙin ciki", 0.90),
        ("swa", "huzuni", 0.95),
        ("yor", "ìbànújẹ́", 0.95),
        ("amh", "ሐዘን", 0.95),
        ("wol", "naqar", 0.85),
        ("sme", "surges", 0.85),
        ("fin", "surullinen", 0.95),
        ("est", "kurb", 0.95),
        ("mhr", "ойго", 0.85),
        ("tur", "üzgün", 0.95),
        ("kal", "aliasunneq", 0.85),
    ],
    "disinformation": [
        ("jav", "kabar palsu", 0.90),
        ("ind", "berita palsu", 0.98),
        ("hau", "karya", 0.90),
        ("swa", "propaganda", 0.85),
        ("yor", "ìròyìn ẹ̀tàn", 0.85),
        ("amh", "የተሳሳተ ዜና", 0.95),
        ("wol", "xibaar bu du dëgg", 0.85),
        ("sme", "boasttoduođaid", 0.75),
        ("fin", "valheellista tietoa", 0.90),
        ("est", "valeuudis", 0.95),
        ("mhr", "ондо огыл увер", 0.80),
        ("tur", "sahte haber", 0.95),
    ],
    "misinformation": [
        ("jav", "orta", 0.80),
        ("ind", "rumor", 0.80),
        ("swa", "uvumi", 0.85),
        ("yor", "ọ̀rọ̀ pipé kọ́", 0.75),
        ("wol", "seenu", 0.85),
        ("fin", "huhu", 0.90),
        ("est", "kuulujutt", 0.90),
        ("tur", "söylenti", 0.85),
    ],
    "hate": [
        ("hau", "ƙiyayya", 0.90),
        ("swa", "chuki", 0.95),
        ("yor", "ìkórìíra", 0.90),
        ("fin", "viha", 0.95),
        ("tur", "nefret", 0.95),
        ("ind", "kebencian", 0.95),
    ],
    "propaganda": [
        ("swa", "propaganda", 0.95),
        ("hau", "farfaganda", 0.90),
        ("amh", "ፕሮፓጋንዳ", 0.95),
        ("ind", "propaganda", 0.98),
        ("fin", "propaganda", 0.95),
        ("tur", "propaganda", 0.98),
    ],
    "regional_threat": [
        ("jav", "mbebayani", 0.90),
        ("ind", "berbahaya", 0.95),
        ("hau", "barazana", 0.90),
        ("swa", "tishio", 0.95),
        ("yor", "ewu", 0.90),
        ("fin", "uhka", 0.95),
        ("tur", "tehdit", 0.95),
        ("amh", "ጉዳት", 0.90),
    ],
}


@dataclass
class TranslationCandidate:
    language: str
    lexeme: str
    confidence: float
    baseline_concept: str

    def to_alignment(self) -> BilingualAlignment:
        return BilingualAlignment(
            baseline_concept=self.baseline_concept,
            source_language=self.language,
            target_lexeme=self.lexeme,
            alignment_confidence=self.confidence,
        )


def _fallback_lookup(baseline_concept: str, target_languages: Iterable[str]) -> list[TranslationCandidate]:
    rows = GATITOS_CRIB.get(baseline_concept, [])
    result: list[TranslationCandidate] = []
    wanted = set(target_languages)
    for language, lexeme, confidence in rows:
        if language in wanted:
            result.append(TranslationCandidate(
                language=language,
                lexeme=lexeme,
                confidence=confidence,
                baseline_concept=baseline_concept,
            ))
    return result


def _translate_via_llm(baseline_concept: str, target_languages: Iterable[str]) -> Optional[list[TranslationCandidate]]:
    api_key = os.getenv(LLM_ENV_KEY)
    if not api_key:
        return None
    base_url = os.getenv(LLM_ENV_URL, "https://api.openai.com/v1")
    model = os.getenv(LLM_ENV_MODEL, "gpt-4o-mini")
    prompt = (
        "You are a cross-lingual lexicographer.  For the baseline concept "
        f"{baseline_concept!r}, output one JSON object per line with keys "
        "'language', 'lexeme', 'confidence'.  Only include entries for these "
        f"language codes: {', '.join(target_languages)}."
    )
    body = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
        "max_tokens": 512,
    }).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept-Encoding": "identity",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    text = payload.get("choices", [{}])[0].get("message", {}).get("content", "") or ""
    candidates: list[TranslationCandidate] = []
    for line in text.splitlines():
        line = line.strip()
        if not line or not line.startswith("{"):
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        try:
            candidates.append(TranslationCandidate(
                language=str(obj["language"]),
                lexeme=str(obj["lexeme"]),
                confidence=float(obj.get("confidence", 0.5)),
                baseline_concept=baseline_concept,
            ))
        except (KeyError, ValueError):
            continue
    return candidates


def translate_seed_concept(
    baseline_concept: str,
    target_languages: Iterable[str],
) -> list[TranslationCandidate]:
    if baseline_concept not in BASELINE_CONCEPTS:
        raise ValueError(f"unknown baseline concept: {baseline_concept!r}")
    target_languages = tuple(target_languages)
    llm_candidates = _translate_via_llm(baseline_concept, target_languages) if os.getenv(LLM_ENV_KEY) else None
    if llm_candidates:
        return llm_candidates
    return _fallback_lookup(baseline_concept, target_languages)
