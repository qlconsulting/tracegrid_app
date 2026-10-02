from __future__ import annotations

import json
from pathlib import Path


def _is_nonempty_str(value: object) -> bool:
    return isinstance(value, str) and value.strip() != ""


def _validate_required_list(data: dict, key: str, prefix: str) -> list[str]:
    errors: list[str] = []
    if key not in data:
        return errors
    value = data.get(key)
    if not isinstance(value, list):
        errors.append(f"{prefix}.{key} must be a list")
        return errors
    for index, item in enumerate(value):
        if not _is_nonempty_str(item):
            errors.append(f"{prefix}.{key}[{index}] must be a non-empty string")
    return errors


def validate_brief(data: dict) -> list[str]:
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["brief must be an object"]

    required_fields = [
        "slug",
        "audience",
        "channel",
        "goal",
        "pitch",
        "evidence_status",
        "predicted_objections",
        "known_objections",
    ]
    for field in required_fields:
        if field not in data:
            errors.append(f"brief.{field} is required")

    for field in ["slug", "audience", "channel", "goal", "pitch", "evidence_status"]:
        if field in data and not _is_nonempty_str(data[field]):
            errors.append(f"brief.{field} must be a non-empty string")

    errors.extend(_validate_required_list(data, "predicted_objections", "brief"))
    errors.extend(_validate_required_list(data, "known_objections", "brief"))
    return errors


def validate_persona(data: dict) -> list[str]:
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["persona must be an object"]

    required_fields = ["id", "role", "context", "constraints", "decision_style"]
    for field in required_fields:
        if field not in data:
            errors.append(f"persona.{field} is required")

    for field in ["id", "role", "context", "decision_style"]:
        if field in data and not _is_nonempty_str(data[field]):
            errors.append(f"persona.{field} must be a non-empty string")

    errors.extend(_validate_required_list(data, "constraints", "persona"))
    return errors


def validate_reaction(data: dict) -> list[str]:
    errors: list[str] = []
    if not isinstance(data, dict):
        return ["reaction must be an object"]

    required_fields = [
        "persona_id",
        "outcome",
        "behavior",
        "reasoning",
        "evidence_level",
        "trigger",
        "objections",
    ]
    for field in required_fields:
        if field not in data:
            errors.append(f"reaction.{field} is required")

    for field in ["persona_id", "outcome", "behavior", "reasoning", "evidence_level", "trigger"]:
        if field in data and not _is_nonempty_str(data[field]):
            errors.append(f"reaction.{field} must be a non-empty string")

    errors.extend(_validate_required_list(data, "objections", "reaction"))
    errors.extend(_validate_required_list(data, "objection_ids", "reaction"))
    return errors


def validate_run_directory(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.exists():
        return [f"run directory does not exist: {path}"]
    if not path.is_dir():
        return [f"run directory is not a directory: {path}"]

    brief_path = path / "brief.json"
    personas_path = path / "personas.json"
    reactions_path = path / "reactions.jsonl"

    if not brief_path.exists():
        errors.append("run directory missing brief.json")
    else:
        try:
            brief_data = json.loads(brief_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"brief.json is not valid JSON: {exc.msg}")
        else:
            errors.extend(validate_brief(brief_data))

    if not personas_path.exists():
        errors.append("run directory missing personas.json")
    else:
        try:
            personas_data = json.loads(personas_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"personas.json is not valid JSON: {exc.msg}")
        else:
            if not isinstance(personas_data, list):
                errors.append("personas.json must be a list")
            else:
                for index, persona in enumerate(personas_data):
                    persona_errors = validate_persona(persona)
                    errors.extend(f"personas.json[{index}]: {message}" for message in persona_errors)

    if not reactions_path.exists():
        errors.append("run directory missing reactions.jsonl")
    else:
        for line_number, raw_line in enumerate(reactions_path.read_text(encoding="utf-8").splitlines(), start=1):
            if not raw_line.strip():
                errors.append(f"reactions.jsonl line {line_number} is blank")
                continue
            try:
                reaction_data = json.loads(raw_line)
            except json.JSONDecodeError as exc:
                errors.append(f"reactions.jsonl line {line_number} is not valid JSON: {exc.msg}")
                continue
            reaction_errors = validate_reaction(reaction_data)
            errors.extend(f"reactions.jsonl line {line_number}: {message}" for message in reaction_errors)

    return errors
