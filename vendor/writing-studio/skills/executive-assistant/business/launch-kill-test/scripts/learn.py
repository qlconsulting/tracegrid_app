from __future__ import annotations

import json
import string
from copy import deepcopy
from pathlib import Path


PROFILE_FILENAME = "profile.json"


def load_profile(root: Path) -> dict:
    profile_path = root / PROFILE_FILENAME
    if not profile_path.exists():
        return _default_profile()

    loaded = json.loads(profile_path.read_text(encoding="utf-8"))
    profile = _default_profile()
    profile.update(loaded)
    profile["runs"] = list(profile.get("runs", []))
    profile["outcomes"] = list(profile.get("outcomes", []))
    profile["confirmed_themes"] = sorted(set(profile.get("confirmed_themes", [])))
    profile["rejected_themes"] = sorted(set(profile.get("rejected_themes", [])))
    profile["theme_facts"] = {
        theme: {
            "confirmed": list(facts.get("confirmed", [])),
            "rejected": list(facts.get("rejected", [])),
        }
        for theme, facts in dict(profile.get("theme_facts", {})).items()
    }
    return profile


def record_run(profile_path: Path, run: dict) -> dict:
    _require_run(run)

    profile = _load_profile_from_path(profile_path)
    profile["runs"].append(deepcopy(run))
    _write_profile(profile_path, profile)
    return profile


def record_outcome(profile_path: Path, outcome: dict) -> dict:
    validated = _validate_outcome(outcome)
    recall = calculate_recall(validated["predicted"], validated["heard"])

    profile = _load_profile_from_path(profile_path)
    outcome_record = deepcopy(validated)
    outcome_record["recall"] = recall
    profile["outcomes"].append(outcome_record)

    for theme in validated.get("confirmed_themes", []):
        _record_theme_fact(profile, theme, "confirmed", validated["run_id"])
    for theme in validated.get("rejected_themes", []):
        _record_theme_fact(profile, theme, "rejected", validated["run_id"])

    profile["confirmed_themes"] = sorted(
        theme
        for theme, facts in profile["theme_facts"].items()
        if facts["confirmed"]
    )
    profile["rejected_themes"] = sorted(
        theme
        for theme, facts in profile["theme_facts"].items()
        if facts["rejected"]
    )
    _write_profile(profile_path, profile)
    return profile


def calculate_recall(predicted: list[str], heard: list[str]) -> dict:
    predicted_themes = _require_string_list(predicted, "predicted")
    heard_themes = _require_string_list(heard, "heard")

    matches: list[dict] = []
    matched_predicted: set[str] = set()
    used_heard_indexes: set[int] = set()

    for index, heard_theme in enumerate(heard_themes):
        if "::" not in heard_theme:
            continue
        predicted_theme, mapped_heard = _parse_explicit_mapping(heard_theme, index)
        if predicted_theme not in predicted_themes or predicted_theme in matched_predicted:
            continue
        matches.append(
            {
                "predicted_theme": predicted_theme,
                "heard_theme": mapped_heard,
                "match_type": "explicit",
            }
        )
        matched_predicted.add(predicted_theme)
        used_heard_indexes.add(index)

    for predicted_theme in predicted_themes:
        if predicted_theme in matched_predicted:
            continue
        best_index: int | None = None
        best_heard: str | None = None
        best_score = 0
        for index, heard_theme in enumerate(heard_themes):
            if index in used_heard_indexes or "::" in heard_theme:
                continue
            score = _token_overlap_score(predicted_theme, heard_theme)
            if score > best_score:
                best_score = score
                best_index = index
                best_heard = heard_theme
        if best_index is None or best_heard is None or best_score <= 0:
            continue
        matches.append(
            {
                "predicted_theme": predicted_theme,
                "heard_theme": best_heard,
                "match_type": "token-overlap-floor",
            }
        )
        matched_predicted.add(predicted_theme)
        used_heard_indexes.add(best_index)

    missed_predicted = [theme for theme in predicted_themes if theme not in matched_predicted]
    unmatched_heard = [
        _parse_explicit_mapping(theme, index)[1] if "::" in theme else theme
        for index, theme in enumerate(heard_themes)
        if index not in used_heard_indexes
    ]
    matched_count = len(matches)
    recall = matched_count / len(predicted_themes) if predicted_themes else 0.0

    return {
        "predicted_count": len(predicted_themes),
        "heard_count": len(heard_themes),
        "matched_count": matched_count,
        "recall": recall,
        "matches": matches,
        "missed_predicted": missed_predicted,
        "unmatched_heard": unmatched_heard,
    }


def _default_profile() -> dict:
    return {
        "runs": [],
        "outcomes": [],
        "confirmed_themes": [],
        "rejected_themes": [],
        "theme_facts": {},
    }


def _load_profile_from_path(profile_path: Path) -> dict:
    if profile_path.exists():
        loaded = json.loads(profile_path.read_text(encoding="utf-8"))
        profile = _default_profile()
        profile.update(loaded)
        return profile
    return _default_profile()


def _write_profile(profile_path: Path, profile: dict) -> None:
    profile_path.parent.mkdir(parents=True, exist_ok=True)
    profile_path.write_text(json.dumps(profile, indent=2), encoding="utf-8")


def _record_theme_fact(profile: dict, theme: str, fact_type: str, run_id: str) -> None:
    facts = profile["theme_facts"].setdefault(theme, {"confirmed": [], "rejected": []})
    if run_id not in facts[fact_type]:
        facts[fact_type].append(run_id)


def _validate_outcome(outcome: dict) -> dict:
    if not isinstance(outcome, dict):
        raise ValueError("outcome must be an object")
    if not _is_nonempty_str(outcome.get("run_id")):
        raise ValueError("run_id must be a non-empty string")

    predicted = _require_string_list(outcome.get("predicted"), "predicted")
    heard = _require_string_list(outcome.get("heard"), "heard")
    confirmed_themes = _require_string_list(outcome.get("confirmed_themes", []), "confirmed_themes")
    rejected_themes = _require_string_list(outcome.get("rejected_themes", []), "rejected_themes")

    overlapping = sorted(set(confirmed_themes) & set(rejected_themes))
    if overlapping:
        raise ValueError(f"themes cannot be both confirmed and rejected: {', '.join(overlapping)}")

    for index, heard_theme in enumerate(heard):
        if "::" not in heard_theme:
            continue
        predicted_theme, _ = _parse_explicit_mapping(heard_theme, index)
        if predicted_theme not in predicted:
            raise ValueError(f"heard[{index}] maps unknown predicted theme: {predicted_theme}")

    return {
        "run_id": outcome["run_id"].strip(),
        "predicted": predicted,
        "heard": heard,
        "confirmed_themes": confirmed_themes,
        "rejected_themes": rejected_themes,
    }


def _require_run(run: dict) -> None:
    if not isinstance(run, dict):
        raise ValueError("run must be an object")
    if not _is_nonempty_str(run.get("run_id")):
        raise ValueError("run.run_id must be a non-empty string")


def _require_string_list(value: object, name: str) -> list[str]:
    if not isinstance(value, list):
        raise ValueError(f"{name} must be a list")

    result: list[str] = []
    for index, item in enumerate(value):
        if not _is_nonempty_str(item):
            raise ValueError(f"{name}[{index}] must be a non-empty string")
        result.append(item.strip())
    return result


def _parse_explicit_mapping(value: str, index: int) -> tuple[str, str]:
    predicted_theme, heard_theme = (segment.strip() for segment in value.split("::", 1))
    if not predicted_theme or not heard_theme:
        raise ValueError(f"heard[{index}] must use non-empty predicted_theme::heard_theme segments")
    return predicted_theme, heard_theme


def _token_overlap_score(predicted_theme: str, heard_theme: str) -> int:
    predicted_normalized = _normalize_text(predicted_theme)
    heard_normalized = _normalize_text(heard_theme)

    if predicted_normalized == heard_normalized:
        return max(1, len(predicted_normalized.split()))

    predicted_tokens = set(predicted_normalized.split())
    heard_tokens = set(heard_normalized.split())
    overlap = predicted_tokens & heard_tokens
    if len(overlap) >= 2:
        return len(overlap)
    if len(overlap) == 1 and (len(predicted_tokens) == 1 or len(heard_tokens) == 1):
        return 1
    return 0


def _normalize_text(text: str) -> str:
    lowered = text.strip().lower().replace("_", " ")
    translation = str.maketrans({character: " " for character in string.punctuation})
    return " ".join(lowered.translate(translation).split())


def _is_nonempty_str(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""
