from __future__ import annotations

import json
from html import escape
from pathlib import Path


def render_report(report: dict, reactions: list[dict]) -> str:
    slug = _text(report.get("slug", ""))
    verdict = _text(report.get("verdict", ""))
    evidence_status = _text(report.get("evidence_status", ""))
    warnings = _as_text_list(report.get("warnings", []))
    reasons = _as_text_list(report.get("reasons", []))
    limitations = _as_text_list(report.get("limitations", []))
    themes = [theme for theme in report.get("themes", []) if isinstance(theme, dict)]

    parts = [
        "<!doctype html>",
        "<html lang=\"en\">",
        "<head>",
        "<meta charset=\"utf-8\">",
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
        f"<title>{slug or 'threads'}</title>",
        "<style>",
        "body{font-family:system-ui,sans-serif;line-height:1.5;margin:2rem;max-width:1000px}",
        "section{margin:1.5rem 0;padding:1rem;border:1px solid #ddd;border-radius:8px}",
        "h1,h2,h3{line-height:1.2}",
        "dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}",
        "dt{font-weight:700}",
        "dd{margin:0}",
        "ul{margin:0.5rem 0 0 1.25rem}",
        ".transcript{background:#fafafa}",
        ".meta{color:#555;font-size:.95rem}",
        ".label{font-weight:700}",
        "</style>",
        "</head>",
        "<body>",
        f"<h1>{slug or 'Threads report'}</h1>",
        "<section>",
        "<h2>Summary</h2>",
        "<dl>",
        f"<dt>Verdict</dt><dd>{verdict}</dd>",
        f"<dt>Evidence status</dt><dd>{evidence_status}</dd>",
        "</dl>",
        "</section>",
        "<section>",
        "<h2>Limitations</h2>",
        "<ul>",
        *(_li(item) for item in limitations or _default_limitations(evidence_status)),
        "</ul>",
        "</section>",
        "<section>",
        "<h2>Themes</h2>",
        _render_themes(themes),
        "</section>",
        "<section>",
        "<h2>Realism warnings</h2>",
        "<ul>",
        *(_li(item) for item in warnings or ["None recorded."]),
        "</ul>",
        "</section>",
        "<section>",
        "<h2>Reasons</h2>",
        "<ul>",
        *(_li(item) for item in reasons or ["None recorded."]),
        "</ul>",
        "</section>",
        "<section>",
        "<h2>Transcripts</h2>",
        *(_render_transcript(reaction) for reaction in reactions),
        "</section>",
        "</body>",
        "</html>",
    ]
    return "".join(parts)


def write_report(run_dir: Path) -> Path:
    run_dir = Path(run_dir)
    report = json.loads((run_dir / "report.json").read_text(encoding="utf-8"))
    reactions = _load_reactions(run_dir / "reactions.jsonl")
    html = render_report(report, reactions)
    output_path = run_dir / "threads.html"
    output_path.write_text(html, encoding="utf-8")
    return output_path


def _load_reactions(path: Path) -> list[dict]:
    reactions: list[dict] = []
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        if not raw_line.strip():
            continue
        reactions.append(json.loads(raw_line))
    return reactions


def _render_themes(themes: list[dict]) -> str:
    if not themes:
        return "<p>None recorded.</p>"

    blocks = ["<ul>"]
    for theme in themes:
        label = _text(theme.get("label", theme.get("theme_id", "")))
        theme_id = _text(theme.get("theme_id", ""))
        grounding = _text(theme.get("grounding", ""))
        severity = _text(theme.get("severity", ""))
        mentions = _text(theme.get("mentions", ""))
        outcomes = theme.get("outcomes", {})
        persona_ids = _as_text_list(theme.get("persona_ids", []))
        triggers = _as_text_list(theme.get("triggers", []))
        blocks.append("<li>")
        blocks.append(f"<div><span class=\"label\">{label}</span> <span class=\"meta\">({theme_id})</span></div>")
        blocks.append("<ul>")
        blocks.append(f"<li>Grounding: {_text(grounding)}</li>")
        blocks.append(f"<li>Severity: {_text(severity)}</li>")
        blocks.append(f"<li>Mentions: {mentions}</li>")
        blocks.append(f"<li>Outcomes: {_text(_format_mapping(outcomes))}</li>")
        blocks.append(f"<li>Personas: {_text(', '.join(persona_ids) if persona_ids else 'None recorded.')}</li>")
        blocks.append(f"<li>Triggers: {_text('; '.join(triggers) if triggers else 'None recorded.')}</li>")
        blocks.append("</ul>")
        blocks.append("</li>")
    blocks.append("</ul>")
    return "".join(blocks)


def _render_transcript(reaction: dict) -> str:
    persona_id = _text(reaction.get("persona_id", ""))
    outcome = _text(reaction.get("outcome", ""))
    behavior = _text(reaction.get("behavior", ""))
    reasoning = _text(reaction.get("reasoning", ""))
    evidence_level = _text(reaction.get("evidence_level", ""))
    trigger = _text(reaction.get("trigger", ""))
    objections = ", ".join(_as_text_list(reaction.get("objections", []))) or "None recorded."

    return "".join(
        [
            "<article class=\"transcript\">",
            f"<h3>{persona_id or 'Persona'}</h3>",
            "<dl>",
            f"<dt>Outcome</dt><dd>{outcome}</dd>",
            f"<dt>Evidence level</dt><dd>{evidence_level}</dd>",
            f"<dt>Trigger</dt><dd>{trigger}</dd>",
            f"<dt>Synthetic quote</dt><dd>{behavior}</dd>",
            f"<dt>Reasoning</dt><dd>{reasoning}</dd>",
            f"<dt>Objections</dt><dd>{objections}</dd>",
            "</dl>",
            "</article>",
        ]
    )


def _default_limitations(evidence_status: str) -> list[str]:
    items = []
    if evidence_status == "assumption-grounded":
        items.append("This run is assumption-grounded, so the findings should be treated as directional.")
    else:
        items.append("This run is evidence-grounded, but the reactions are still synthetic and non-predictive.")
    items.append("Synthetic reactions are illustrative rather than statistically representative.")
    return items


def _format_mapping(mapping: object) -> str:
    if not isinstance(mapping, dict) or not mapping:
        return "None recorded."
    items = [f"{key}: {value}" for key, value in mapping.items()]
    return "; ".join(items)


def _as_text_list(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [_text(item) for item in value if isinstance(item, str) and item.strip()]


def _li(text: str) -> str:
    return f"<li>{_text(text)}</li>"


def _text(value: object) -> str:
    return escape("" if value is None else str(value), quote=True)
