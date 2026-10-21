"""LexC-Gen style Controlled Text Generation prompt builder.

Two behaviours:

* If ``LEXCGEN_LLM_KEY`` is set the module will POST prompts to an
  OpenAI-compatible endpoint (base URL from ``LEXCGEN_LLM_URL``).  Nothing here
  hard-codes a provider or reads a repo secret.
* Otherwise the fallback deterministic synthesizer produces stand-in strings
  from the seed lexicon so the sandbox pipeline runs offline and end-to-end.

The output shape is identical in both modes so downstream filtering does not
care whether an LLM ran.
"""

from __future__ import annotations

import json
import os
import random
import textwrap
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Iterable, Optional

from .schema import BASELINE_CONCEPTS, LexiconEntry


LLM_ENV_KEY = "LEXCGEN_LLM_KEY"
LLM_ENV_URL = "LEXCGEN_LLM_URL"
LLM_ENV_MODEL = "LEXCGEN_LLM_MODEL"


@dataclass
class LexiconConditionedPrompt:
    target_language: str
    baseline_concept: str
    bilingual_examples: list[tuple[str, str]] = field(default_factory=list)
    seed_tokens: list[str] = field(default_factory=list)
    num_examples: int = 12
    instructions: str = ""

    def render(self) -> str:
        seed_line = ", ".join(self.seed_tokens) if self.seed_tokens else "(none)"
        examples_block = "\n".join(
            f"- {source_lex} :: {target_lex}"
            for source_lex, target_lex in self.bilingual_examples
        ) or "- (no bilingual examples supplied)"
        prompt = f"""
        You are a careful lexicographer working for TraceGrid.
        Task: produce {self.num_examples} short, culturally faithful sentences in
        the target language {self.target_language!r} that would activate the
        baseline concept {self.baseline_concept!r}.

        Constraints:
        - Every sentence must include at least one of the seed tokens.
        - Do not invent tokens outside the seed list.
        - No English translations in the output.
        - No proper nouns beyond well-known place or organization names.
        - Stay within 20 tokens per sentence.

        Seed tokens: {seed_line}

        Bilingual example pairs (source :: target):
        {examples_block}

        Extra instructions:
        {self.instructions or '(none)'}

        Return one sentence per line.  No commentary.
        """
        return textwrap.dedent(prompt).strip()


def _fallback_synthesize(
    target_language: str,
    baseline_concept: str,
    seed_tokens: list[str],
    num_examples: int,
    rng: random.Random,
) -> list[str]:
    fillers = {
        "jav": ["kang", "ing", "iku", "banjur"],
        "sun": ["nu", "sareng", "eta", "tur"],
        "ban": ["ring", "sane", "punika", "sami"],
        "ind": ["di", "adalah", "itu", "juga"],
        "hau": ["da", "wanda", "kuma", "sosai"],
        "swa": ["ni", "ambaye", "ndani", "pia"],
        "yor": ["ni", "tí", "àti", "gan"],
        "amh": ["ነው", "የሆነ", "ውስጥ", "ሁሉ"],
        "wol": ["di", "ci", "ak", "ba"],
        "sme": ["dat", "guhte", "sisa", "maiddái"],
        "fin": ["on", "joka", "sisällä", "myös"],
        "est": ["on", "kes", "sees", "ka"],
        "mhr": ["уло", "тыгыде", "тӱр", "тыгыз"],
        "tur": ["ki", "olan", "içinde", "de"],
        "kal": ["tassa", "una", "iluani", "aamma"],
    }.get(target_language, ["ni", "ma", "la", "sa"])
    lines: list[str] = []
    seed_pool = list(seed_tokens) or [target_language]
    for _ in range(num_examples):
        length = rng.randint(4, 10)
        tokens = [rng.choice(seed_pool)]
        while len(tokens) < length:
            tokens.append(rng.choice(seed_pool + fillers))
        rng.shuffle(tokens)
        lines.append(" ".join(tokens) + ".")
    return lines


def _call_llm(prompt: str) -> Optional[list[str]]:
    api_key = os.getenv(LLM_ENV_KEY)
    if not api_key:
        return None
    base_url = os.getenv(LLM_ENV_URL, "https://api.openai.com/v1")
    model = os.getenv(LLM_ENV_MODEL, "gpt-4o-mini")
    body = json.dumps({
        "model": model,
        "messages": [
            {"role": "system", "content": "You produce culturally faithful lexicon examples."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.4,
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
    return [line.strip() for line in text.splitlines() if line.strip()]


def generate_controlled_examples(
    target_language: str,
    baseline_concept: str,
    seed_entries: Iterable[LexiconEntry],
    bilingual_examples: Iterable[tuple[str, str]] = (),
    num_examples: int = 12,
    seed: int = 0,
) -> dict:
    """Return synthetic examples for a language/concept, plus provenance info."""

    if baseline_concept not in BASELINE_CONCEPTS:
        raise ValueError(f"unknown baseline concept: {baseline_concept!r}")
    seed_tokens = [entry.token for entry in seed_entries if entry.language == target_language]
    prompt = LexiconConditionedPrompt(
        target_language=target_language,
        baseline_concept=baseline_concept,
        bilingual_examples=list(bilingual_examples),
        seed_tokens=seed_tokens,
        num_examples=num_examples,
    ).render()
    provenance = "fallback"
    generated = _call_llm(prompt) if os.getenv(LLM_ENV_KEY) else None
    if generated:
        provenance = f"llm:{os.getenv(LLM_ENV_MODEL, 'unknown')}"
    else:
        rng = random.Random(seed)
        generated = _fallback_synthesize(
            target_language, baseline_concept, seed_tokens, num_examples, rng
        )
    return {
        "language": target_language,
        "baseline_concept": baseline_concept,
        "seed_tokens": seed_tokens,
        "prompt": prompt,
        "provenance": provenance,
        "examples": generated,
    }
