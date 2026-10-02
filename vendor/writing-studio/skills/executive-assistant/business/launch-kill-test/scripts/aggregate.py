from __future__ import annotations

import json
import string
from collections import Counter
from pathlib import Path

from scripts.validate import validate_reaction, validate_run_directory


REJECT_TOKENS = {"reject", "stop", "ignore", "bounce", "abandon", "decline"}
DRAG_TOKENS = {"hesitate", "delay", "wait", "ask", "question", "investigate", "consider", "not_now"}
POSITIVE_TOKENS = ("buy", "launch", "accept", "proceed", "subscribe", "convert")


def load_reactions(path: Path) -> list[dict]:
    reactions: list[dict] = []
    for line_number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not raw_line.strip():
            raise ValueError(f"reactions.jsonl line {line_number} is blank")
        try:
            reaction = json.loads(raw_line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"reactions.jsonl line {line_number} is not valid JSON: {exc.msg}") from exc
        errors = validate_reaction(reaction)
        if errors:
            raise ValueError("; ".join(f"reactions.jsonl line {line_number}: {error}" for error in errors))
        reactions.append(reaction)
    return reactions


def extract_themes(reactions: list[dict]) -> list[dict]:
    grouped: dict[tuple[str, str], dict] = {}
    for reaction in reactions:
        objections = reaction.get("objections", [])
        explicit_ids = reaction.get("objection_ids", [])
        for index, objection in enumerate(objections):
            theme_id = _theme_id_for(objection, explicit_ids, index)
            grounding = _normalize_grounding(reaction.get("evidence_level", "assumption-grounded"))
            key = (theme_id, grounding)
            theme = grouped.setdefault(
                key,
                {
                    "theme_id": theme_id,
                    "label": objection.strip(),
                    "grounding": grounding,
                    "mentions": 0,
                    "outcomes": Counter(),
                    "persona_ids": [],
                    "triggers": [],
                },
            )
            outcome = _normalize_outcome(reaction.get("outcome", ""))
            theme["mentions"] += 1
            theme["outcomes"][outcome] += 1
            persona_id = reaction.get("persona_id")
            if persona_id not in theme["persona_ids"]:
                theme["persona_ids"].append(persona_id)
            trigger = reaction.get("trigger")
            if trigger not in theme["triggers"]:
                theme["triggers"].append(trigger)

    themes: list[dict] = []
    for theme in grouped.values():
        theme["outcomes"] = dict(sorted(theme["outcomes"].items()))
        theme["severity"] = _score_severity(theme["outcomes"])
        themes.append(theme)
    return sorted(themes, key=lambda theme: (theme["theme_id"], theme["grounding"]))


def check_saturation(reactions: list[dict], window: int = 3) -> dict:
    if len(reactions) <= window:
        return {"complete": False, "new_theme_ids": _render_new_theme_ids(_theme_keys(reactions)), "window": window}

    leading = reactions[:-window]
    trailing = reactions[-window:]
    known_theme_keys = _theme_keys(leading)
    recent_theme_keys = _theme_keys(trailing)
    new_theme_ids = _render_new_theme_ids(recent_theme_keys - known_theme_keys)
    return {"complete": not new_theme_ids, "new_theme_ids": new_theme_ids, "window": window}


def compute_verdict(themes: list[dict], saturation: dict, evidence_status: str) -> dict:
    warnings: list[str] = []
    reasons: list[str] = []

    if evidence_status.strip().lower() != "evidence-grounded":
        warnings.append("Evidence is thin; this run is assumption-grounded.")

    if not saturation.get("complete", False):
        window = saturation.get("window", 3)
        warnings.append(
            f"Saturation is incomplete; the final {window} reactions introduced new themes."
        )

    if _looks_implausibly_optimistic(themes):
        warnings.append("Reaction outcomes look implausibly optimistic for a kill test.")

    grounded_killers = [
        theme
        for theme in themes
        if theme.get("grounding") == "evidence-grounded" and theme.get("severity") == "KILLER"
    ]
    any_killers = any(theme.get("severity") == "KILLER" for theme in themes)
    any_drags = any(theme.get("severity") == "DRAG" for theme in themes)

    if grounded_killers and not warnings:
        reasons.append("Evidence-grounded killer objections remain unresolved.")
        verdict = "STOP"
    elif grounded_killers:
        reasons.append("Evidence-grounded killer objections need another grounded pass.")
        verdict = "RERUN"
    elif any_killers:
        reasons.append("Killer objections remain unresolved.")
        verdict = "RERUN"
    elif any_drags:
        reasons.append("Fixable drag objections remain before launch.")
        verdict = "RERUN"
    elif warnings:
        reasons.append("The signal is not yet realistic enough for a launch decision.")
        verdict = "RERUN"
    else:
        reasons.append("No unresolved killer or drag objections remain in the tested scope.")
        verdict = "LAUNCH"

    return {"verdict": verdict, "warnings": warnings, "reasons": reasons}


def aggregate_run(run_dir: Path) -> dict:
    errors = validate_run_directory(run_dir)
    if errors:
        raise ValueError("; ".join(errors))

    brief = json.loads((run_dir / "brief.json").read_text(encoding="utf-8"))
    personas = json.loads((run_dir / "personas.json").read_text(encoding="utf-8"))
    reactions = load_reactions(run_dir / "reactions.jsonl")
    themes = extract_themes(reactions)
    saturation = check_saturation(reactions)
    verdict = compute_verdict(themes, saturation, brief["evidence_status"])

    report = {
        "slug": brief["slug"],
        "evidence_status": brief["evidence_status"],
        "persona_count": len(personas),
        "reaction_count": len(reactions),
        "themes": themes,
        "saturation": saturation,
        "verdict": verdict["verdict"],
        "warnings": verdict["warnings"],
        "reasons": verdict["reasons"],
    }
    (run_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _theme_keys(reactions: list[dict]) -> set[tuple[str, str]]:
    theme_keys: set[tuple[str, str]] = set()
    for reaction in reactions:
        explicit_ids = reaction.get("objection_ids", [])
        grounding = _normalize_grounding(reaction.get("evidence_level", "assumption-grounded"))
        for index, objection in enumerate(reaction.get("objections", [])):
            theme_id = _theme_id_for(objection, explicit_ids, index)
            theme_keys.add((theme_id, grounding))
    return theme_keys


def _render_new_theme_ids(theme_keys: set[tuple[str, str]]) -> list[str]:
    return sorted({theme_id for theme_id, _grounding in theme_keys})


def _theme_id_for(objection: str, explicit_ids: object, index: int) -> str:
    if not isinstance(explicit_ids, list):
        explicit_ids = []
    if index < len(explicit_ids):
        explicit_id = explicit_ids[index]
        if isinstance(explicit_id, str) and explicit_id.strip():
            return explicit_id.strip()
    return _normalize_text(objection)


def _normalize_text(text: str) -> str:
    lowered = text.strip().lower()
    translation = str.maketrans({character: " " for character in string.punctuation})
    normalized = lowered.translate(translation)
    return "_".join(part for part in normalized.split() if part)


def _normalize_grounding(evidence_level: str) -> str:
    value = evidence_level.strip().lower()
    if value == "evidence-grounded":
        return "evidence-grounded"
    return "assumption-grounded"


def _normalize_outcome(outcome: str) -> str:
    return outcome.strip().lower()


def _score_severity(outcomes: dict[str, int]) -> str:
    outcome_names = tuple(outcomes)
    if any(_classify_outcome(outcome) == "KILLER" for outcome in outcome_names):
        return "KILLER"
    if any(_classify_outcome(outcome) == "DRAG" for outcome in outcome_names):
        return "DRAG"
    return "GRUMBLE"


def _classify_outcome(outcome: str) -> str:
    normalized = _normalize_text(outcome)
    if normalized in REJECT_TOKENS:
        return "KILLER"
    if normalized in DRAG_TOKENS:
        return "DRAG"

    outcome_words = set(normalized.split("_")) if normalized else set()
    if outcome_words & REJECT_TOKENS:
        return "KILLER"
    if outcome_words & {token for token in DRAG_TOKENS if "_" not in token}:
        return "DRAG"
    return "GRUMBLE"


def _looks_implausibly_optimistic(themes: list[dict]) -> bool:
    if not themes:
        return False
    positive_mentions = 0
    total_mentions = 0
    for theme in themes:
        outcomes = theme.get("outcomes", {})
        mentions = int(theme.get("mentions", 0))
        total_mentions += mentions
        if outcomes and all(any(token in outcome for token in POSITIVE_TOKENS) for outcome in outcomes):
            positive_mentions += mentions
    return total_mentions >= 3 and positive_mentions == total_mentions
