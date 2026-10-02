from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from scripts.aggregate import aggregate_run


def compare_personas(before: list[dict], after: list[dict]) -> list[str]:
    errors: list[str] = []

    before_duplicates = _duplicate_ids(before)
    after_duplicates = _duplicate_ids(after)
    errors.extend(f"duplicate persona ID in before panel: {persona_id}" for persona_id in before_duplicates)
    errors.extend(f"duplicate persona ID in after panel: {persona_id}" for persona_id in after_duplicates)
    if errors:
        return errors

    before_by_id = {persona.get("id"): persona for persona in before}
    after_by_id = {persona.get("id"): persona for persona in after}

    if set(before_by_id) != set(after_by_id):
        return ["persona IDs must match"]

    for persona_id in sorted(before_by_id):
        if before_by_id[persona_id] != after_by_id[persona_id]:
            errors.append(f"persona {persona_id} changed")
    return errors


def changed_fields(before_brief: dict, after_brief: dict) -> list[str]:
    field_names = sorted(set(before_brief) | set(after_brief))
    return [field_name for field_name in field_names if before_brief.get(field_name) != after_brief.get(field_name)]


def compare_runs(before_dir: Path, after_dir: Path) -> dict:
    before_report = _load_report(before_dir)
    after_report = _load_report(after_dir)
    before_brief = _load_json(before_dir / "brief.json")
    after_brief = _load_json(after_dir / "brief.json")
    before_personas = _load_json(before_dir / "personas.json")
    after_personas = _load_json(after_dir / "personas.json")

    persona_errors = compare_personas(before_personas, after_personas)
    if persona_errors:
        raise ValueError("; ".join(persona_errors))

    brief_changes = changed_fields(before_brief, after_brief)
    if len(brief_changes) > 1:
        raise ValueError(f"more than one brief field changed: {', '.join(brief_changes)}")

    before_themes = _theme_keys(before_report.get("themes", []))
    after_themes = _theme_keys(after_report.get("themes", []))

    comparison = {
        "before_slug": before_report.get("slug", ""),
        "after_slug": after_report.get("slug", ""),
        "changed_fields": brief_changes,
        "killed_themes": _render_theme_keys(before_themes - after_themes),
        "surviving_themes": _render_theme_keys(before_themes & after_themes),
        "introduced_themes": _render_theme_keys(after_themes - before_themes),
    }
    (after_dir / "comparison.json").write_text(json.dumps(comparison, indent=2), encoding="utf-8")
    return comparison


def _load_report(run_dir: Path) -> dict:
    report_path = run_dir / "report.json"
    if not report_path.exists():
        return aggregate_run(run_dir)
    return _load_json(report_path)


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _duplicate_ids(personas: list[dict]) -> list[str]:
    counts = Counter(
        persona_id
        for persona in personas
        if isinstance(persona, dict)
        for persona_id in [persona.get("id")]
        if isinstance(persona_id, str) and persona_id.strip()
    )
    return sorted(persona_id for persona_id, count in counts.items() if count > 1)


def _theme_keys(themes: list[dict]) -> set[tuple[str, str]]:
    return {
        (theme_id, grounding)
        for theme in themes
        if isinstance(theme, dict)
        for theme_id in [theme.get("theme_id")]
        for grounding in [theme.get("grounding")]
        if isinstance(theme_id, str) and theme_id.strip() and isinstance(grounding, str) and grounding.strip()
    }


def _render_theme_keys(theme_keys: set[tuple[str, str]]) -> list[list[str]]:
    return [list(theme_key) for theme_key in sorted(theme_keys)]
