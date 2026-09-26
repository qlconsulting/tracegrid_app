"""End-to-end sandbox pipeline (Step 7).

Runs the full workflow inside the sandbox and writes
``src/localization_sandbox/VADER_STRESS_TEST_REPORT.md``.  Nothing here calls
the live TraceGrid pipeline.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from .input_label_filter import filter_generated_examples
from .lexcgen_ctg import generate_controlled_examples
from .lexcgen_translate import translate_seed_concept
from .perturbation_analysis import PerturbationReport, run_perturbation
from .schema import (
    BASELINE_CONCEPTS,
    BilingualAlignment,
    ContextualVariance,
    CulturalLexicon,
    CulturalMarker,
    LexiconEntry,
)
from .stress_test_benchmarks import (
    BenchmarkSample,
    BenchmarkSet,
    flatten_samples,
    load_benchmarks,
)
from .test_vader_runtime import RuntimeReport, run_runtime_checks


ROOT = Path(__file__).resolve().parent
LEXICON_DIR = ROOT / "lexicons"
REPORT_DIR = ROOT / "reports"
BASELINE_SEED = LEXICON_DIR / "baseline_seed.txt"
EXTENDED_SCHEMA_JSON = LEXICON_DIR / "extended_schema.json"
EXTENDED_VADER_TXT = LEXICON_DIR / "cultural_additions.txt"
REPORT_PATH = ROOT / "VADER_STRESS_TEST_REPORT.md"

# Mapping from framework category to LexC-Gen baseline concept.
CATEGORY_TO_CONCEPT = {
    "polarization": "propaganda",
    "deception": "sentiment_negative",
    "bias": "biased",
    "misinformation": "misinformation",
    "disinformation": "disinformation",
    "threat_or_defense": "regional_threat",
}


TOKEN_RE = re.compile(r"[\w'\u0080-\uFFFF]+", re.UNICODE)


def _parse_seed_line(line: str) -> LexiconEntry | None:
    line = line.rstrip()
    if not line.strip() or line.lstrip().startswith("#"):
        return None
    parts = line.split("\t")
    if len(parts) < 4:
        return None
    token, valence_str, std_str, aux = parts[0], parts[1], parts[2], parts[3]
    language, category, role, markers = (aux.split("|") + ["", "", "", ""])[:4]
    valence = float(valence_str)
    std = float(std_str) if std_str.strip() else None
    marker_tags = [m for m in markers.split(",") if m and m != "-"]
    cultural_markers: list[CulturalMarker] = []
    region_by_lang = {
        "jav": "Java, Indonesia", "sun": "West Java, Indonesia", "ban": "Bali, Indonesia",
        "ind": "Indonesia", "min": "West Sumatra, Indonesia", "ace": "Aceh, Indonesia",
        "bug": "South Sulawesi, Indonesia",
        "hau": "Nigeria, Niger", "swa": "East Africa", "yor": "Nigeria, Benin",
        "amh": "Ethiopia", "wol": "Senegal, Gambia", "ibo": "Nigeria",
        "sme": "Sápmi (Northern Europe)", "fin": "Finland", "est": "Estonia",
        "mhr": "Mari El, Russia", "tur": "Türkiye and Cyprus",
        "kal": "Greenland (Kalaallisut)",
    }
    region = region_by_lang.get(language, language)
    for tag in marker_tags:
        try:
            cultural_markers.append(CulturalMarker(tag=tag, region=region))
        except ValueError:
            continue
    return LexiconEntry(
        token=token,
        valence=valence,
        language=language,
        category=category,
        role=role or "content",
        std=std,
        cultural_markers=cultural_markers,
        provenance="seed",
    )


def load_seed_lexicon(path: Path = BASELINE_SEED) -> CulturalLexicon:
    entries: list[LexiconEntry] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        entry = _parse_seed_line(raw)
        if entry is not None:
            entries.append(entry)
    return CulturalLexicon(entries=entries)


def _attach_contextual_variance(lex: CulturalLexicon) -> None:
    for entry in lex.entries:
        if entry.role != "content" or entry.category == "neutral":
            continue
        base = entry.valence
        # Confidence stays high for direct socio-political markers, drops for
        # regional idioms that flip based on local usage.
        confidence = 0.90
        shifts = {"formal_press": round(base * 0.85, 3)}
        if any(m.tag in {"localized_slang", "regional_idiom"} for m in entry.cultural_markers):
            confidence = 0.75
            shifts["diaspora_community"] = round(base * 0.60, 3)
        if entry.category == "threat_or_defense":
            shifts["ceasefire_context"] = round(base * 0.40, 3)
        entry.contextual_variance = ContextualVariance(
            baseline_valence=base,
            context_shifts=shifts,
            confidence=confidence,
        )


def _attach_bilingual_alignments(lex: CulturalLexicon) -> None:
    languages = sorted({entry.language for entry in lex.entries})
    for concept, category in [
        ("sentiment_positive", "neutral"),
        ("sentiment_negative", "neutral"),
        ("disinformation", "disinformation"),
        ("misinformation", "misinformation"),
        ("regional_threat", "threat_or_defense"),
        ("propaganda", "disinformation"),
    ]:
        translations = translate_seed_concept(concept, languages)
        by_lang = {tc.language: tc for tc in translations}
        for entry in lex.entries:
            candidate = by_lang.get(entry.language)
            if not candidate:
                continue
            if entry.token.lower() != candidate.lexeme.lower():
                continue
            alignment = candidate.to_alignment()
            entry.bilingual_alignments.append(alignment)


def _augment_with_ctg(lex: CulturalLexicon) -> dict:
    """Run the CTG loop and record filter outcomes.  The generated strings are
    not merged into the lexicon (they are sentences, not lexemes).  We keep
    them for the audit report so the workflow is fully exercised.
    """

    generation_log: list[dict] = []
    languages = sorted({entry.language for entry in lex.entries})
    for language in languages:
        for concept in ("disinformation", "regional_threat", "sentiment_negative"):
            record = generate_controlled_examples(
                target_language=language,
                baseline_concept=concept,
                seed_entries=lex.entries,
                bilingual_examples=[
                    (concept.replace("_", " "), entry.token)
                    for entry in lex.entries[:3]
                    if entry.language == language
                ],
                num_examples=8,
                seed=hash((language, concept)) % 1_000_000,
            )
            outcome = filter_generated_examples(
                record["examples"],
                baseline_concept=concept,
                seed_entries=lex.entries,
                target_language=language,
                min_matches=1,
            )
            generation_log.append({
                "language": language,
                "baseline_concept": concept,
                "provenance": record["provenance"],
                "generated_count": len(record["examples"]),
                "kept_count": len(outcome.kept),
                "rejected_reasons": outcome.summary()["reject_reasons"],
                "sample_kept": outcome.kept[:2],
            })
    return {"log": generation_log}


@dataclass
class MatchRate:
    total_samples: int
    activated: int
    per_family: dict[str, dict]


def compute_token_match_rate(
    lex: CulturalLexicon,
    samples: list[BenchmarkSample],
) -> MatchRate:
    per_family: dict[str, dict] = {}
    activated_total = 0
    for sample in samples:
        tokens = {tok.lower() for tok in TOKEN_RE.findall(sample.text)}
        lex_tokens = {
            entry.token.lower() for entry in lex.by_language(sample.language)
        }
        activated = bool(tokens & lex_tokens)
        family_slot = per_family.setdefault(
            sample.family, {"total": 0, "activated": 0, "by_language": {}}
        )
        family_slot["total"] += 1
        lang_slot = family_slot["by_language"].setdefault(
            sample.language, {"total": 0, "activated": 0}
        )
        lang_slot["total"] += 1
        if activated:
            family_slot["activated"] += 1
            lang_slot["activated"] += 1
            activated_total += 1
    return MatchRate(
        total_samples=len(samples),
        activated=activated_total,
        per_family=per_family,
    )


def _write_report(
    lex: CulturalLexicon,
    benchmarks: list[BenchmarkSet],
    match_rate: MatchRate,
    runtime: RuntimeReport,
    perturbation: PerturbationReport,
    generation: dict,
    generated_at: str,
) -> None:
    integrity_pass = runtime.passed and perturbation.total_out_of_bounds == 0
    integrity_flag = "PASS" if integrity_pass else "FAIL"

    lines: list[str] = []
    lines.append("# VADER cultural nuance stress test report")
    lines.append("")
    lines.append(f"Generated inside the sandbox on {generated_at}.  No production module imports from this folder.")
    lines.append("")
    lines.append("## Executive summary")
    lines.append("")
    lines.append(f"- Sandbox lexicon size: {len(lex.entries)} entries across {len(set(e.language for e in lex.entries))} languages")
    lines.append(f"- Benchmark families: {len(benchmarks)}")
    lines.append(f"- Benchmark samples ingested: {match_rate.total_samples}")
    lines.append(f"- Token match rate: {match_rate.activated} / {match_rate.total_samples} = {match_rate.activated / max(match_rate.total_samples, 1):.4f}")
    lines.append(f"- Runtime checks: {sum(1 for c in runtime.checks if c.passed)} / {len(runtime.checks)} passed; exceptions: {len(runtime.exceptions)}")
    lines.append(f"- Perturbation records: {len(perturbation.records)} across {len(perturbation.per_language)} languages")
    lines.append(f"- Out-of-bounds VADER outputs: {perturbation.total_out_of_bounds}")
    lines.append(f"- **Logic Integrity Flag: {integrity_flag}**")
    lines.append("")

    lines.append("## Token match rate")
    lines.append("")
    lines.append("| Family | Samples | Activated | Rate |")
    lines.append("| --- | ---: | ---: | ---: |")
    for family, block in sorted(match_rate.per_family.items()):
        total = block["total"]
        activated = block["activated"]
        rate = activated / total if total else 0.0
        lines.append(f"| {family} | {total} | {activated} | {rate:.4f} |")
    lines.append("")

    lines.append("### Per-language activation")
    lines.append("")
    lines.append("| Language | Family | Samples | Activated | Rate |")
    lines.append("| --- | --- | ---: | ---: | ---: |")
    for family, block in sorted(match_rate.per_family.items()):
        for language, lang_block in sorted(block["by_language"].items()):
            total = lang_block["total"]
            activated = lang_block["activated"]
            rate = activated / total if total else 0.0
            lines.append(f"| {language} | {family} | {total} | {activated} | {rate:.4f} |")
    lines.append("")

    lines.append("## Compound score stability (permutation testing)")
    lines.append("")
    lines.append("| Language | Family | Records | Mean Δ compound | Std Δ compound | Mean variance | Direction consistency | OOB hits |")
    lines.append("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |")
    for stat in perturbation.per_language:
        lines.append(
            f"| {stat.language} | {stat.family} | {stat.n} | "
            f"{stat.mean_delta:+.4f} | {stat.std_delta:.4f} | {stat.mean_variance:.4f} | "
            f"{stat.direction_consistency_rate:.4f} | {stat.out_of_bounds_hits} |"
        )
    lines.append("")

    lines.append("### Aggregate by family")
    lines.append("")
    lines.append("| Family | Records | Mean Δ | Std Δ | Direction consistency | OOB hits |")
    lines.append("| --- | ---: | ---: | ---: | ---: | ---: |")
    for family, block in sorted(perturbation.per_family.items()):
        lines.append(
            f"| {family} | {block['count']} | {block['mean_delta']:+.4f} | {block['std_delta']:.4f} | "
            f"{block['direction_consistency_rate']:.4f} | {block['out_of_bounds_hits']} |"
        )
    lines.append("")

    lines.append("## VADER runtime invariants")
    lines.append("")
    for check in runtime.checks:
        symbol = "PASS" if check.passed else "FAIL"
        lines.append(f"- **{check.name}: {symbol}** — {check.detail}")
    if runtime.exceptions:
        lines.append("")
        lines.append("### Exceptions during runtime checks")
        for exc in runtime.exceptions:
            lines.append(f"- {exc}")
    lines.append("")

    lines.append("## Lexicon-conditioned generation audit")
    lines.append("")
    lines.append("Every entry below is a CTG batch produced through `lexcgen_ctg.py`. When `LEXCGEN_LLM_KEY` is unset the sandbox falls back to a deterministic synthesizer so the pipeline still runs offline; the `provenance` column shows which path was taken.")
    lines.append("")
    lines.append("| Language | Concept | Provenance | Generated | Kept after filter | Reject reasons |")
    lines.append("| --- | --- | --- | ---: | ---: | --- |")
    for row in generation["log"]:
        reasons = ", ".join(f"{k}:{v}" for k, v in sorted(row["rejected_reasons"].items())) or "(none)"
        lines.append(
            f"| {row['language']} | {row['baseline_concept']} | {row['provenance']} | "
            f"{row['generated_count']} | {row['kept_count']} | {reasons} |"
        )
    lines.append("")

    lines.append("## Reproduction")
    lines.append("")
    lines.append("```bash")
    lines.append("pip install vaderSentiment")
    lines.append("python3 -m src.localization_sandbox.run_pipeline")
    lines.append("```")
    lines.append("")
    lines.append("Set `LEXCGEN_LLM_KEY` and `LEXCGEN_LLM_URL` to route CTG through an OpenAI-compatible endpoint.  The sandbox pipeline reads no repo secrets and touches nothing outside `src/localization_sandbox/`.")
    lines.append("")

    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")


def run(seed: int = 20260925) -> dict:
    generated_at = datetime.now(timezone.utc).isoformat()
    print(f"[pipeline] start {generated_at}")
    lex = load_seed_lexicon(BASELINE_SEED)
    _attach_contextual_variance(lex)
    _attach_bilingual_alignments(lex)

    lex.save_json(EXTENDED_SCHEMA_JSON)
    lex.save_vader_text(EXTENDED_VADER_TXT)
    print(f"[pipeline] wrote extended schema ({len(lex.entries)} entries)")

    generation = _augment_with_ctg(lex)
    print(f"[pipeline] lexcgen: {len(generation['log'])} batches processed")

    benchmarks = load_benchmarks()
    samples = flatten_samples(benchmarks)
    match_rate = compute_token_match_rate(lex, samples)
    print(f"[pipeline] token match rate: {match_rate.activated}/{match_rate.total_samples}")

    runtime = run_runtime_checks(lex)
    print(f"[pipeline] runtime checks: {sum(1 for c in runtime.checks if c.passed)}/{len(runtime.checks)} passed, exceptions: {len(runtime.exceptions)}")

    perturbation = run_perturbation(lex, samples, runs_per_language=5, seed=seed)
    print(f"[pipeline] perturbation records: {len(perturbation.records)} (OOB {perturbation.total_out_of_bounds})")

    _write_report(
        lex=lex,
        benchmarks=benchmarks,
        match_rate=match_rate,
        runtime=runtime,
        perturbation=perturbation,
        generation=generation,
        generated_at=generated_at,
    )

    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    (REPORT_DIR / "runtime_report.json").write_text(
        json.dumps(runtime.to_dict(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (REPORT_DIR / "perturbation_report.json").write_text(
        json.dumps(perturbation.to_dict(), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (REPORT_DIR / "generation_log.json").write_text(
        json.dumps(generation, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    integrity = "PASS" if runtime.passed and perturbation.total_out_of_bounds == 0 else "FAIL"
    print(f"[pipeline] integrity: {integrity}")
    return {
        "generated_at": generated_at,
        "integrity": integrity,
        "runtime": runtime.to_dict(),
        "match_rate": {"total": match_rate.total_samples, "activated": match_rate.activated},
        "perturbation": {"records": len(perturbation.records), "oob": perturbation.total_out_of_bounds},
    }


if __name__ == "__main__":
    run()
