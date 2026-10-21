"""The Crowdflow pipeline: brief -> personas -> simulation -> report.

Runs the three model stages (brief expansion, persona casting, per-person
simulation) against an OpenAI-compatible API, then hands the artifacts to the
bundled stdlib-only scoring scripts in `crowdflow_cli/scoring/` for scoring and
rendering, so the numbers stay the exact same ones the skill produces.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from . import prompts
from . import settings as settings_mod
from .llm import Client, LLMError
from .term import colored


def _find_scripts_dir() -> Path:
    """Locate the bundled scoring modules (aggregate/threads/compare.py).

    They ship inside the package as `crowdflow_cli/scoring/`, so the path is
    stable in a source checkout and after `pip install .`.
    """
    return Path(__file__).resolve().parent / "scoring"


SCRIPTS_DIR = _find_scripts_dir()

_scripts_error = (
    "could not find the crowdflow scoring scripts (aggregate.py, threads.py, "
    "compare.py). Reinstall with `pip install .` or run from the crowdflow-cli "
    "source checkout."
)


def _resolve_aggregate():
    """Import the bundled aggregate module for in-process scoring helpers.

    It is imported by name (with the scoring dir on sys.path) so the exact same
    module object the subprocess scripts use is shared here. Called explicitly
    at each use site because module-level ``__getattr__`` does not back bare
    global name lookups inside functions.
    """
    if str(SCRIPTS_DIR) not in sys.path:
        sys.path.insert(0, str(SCRIPTS_DIR))
    import aggregate  # noqa: PLC0415
    return aggregate


def _load_settings(settings=None) -> settings_mod.Settings:
    return settings or settings_mod.load_settings()


# --- file helpers -------------------------------------------------------------


def _write_json(path: Path, obj: Any) -> None:
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=True), encoding="utf-8")


def load_brief(run_dir: Path) -> dict:
    path = run_dir / "brief.json"
    if not path.exists():
        raise LLMError(f"{path} does not exist")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        raise LLMError(f"could not read {path}: {exc}") from exc


def load_personas(run_dir: Path) -> list[dict]:
    path = run_dir / "personas.json"
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        raw = raw.get("personas", raw)
    if isinstance(raw, list):
        return raw
    raise LLMError(f"{path} is not a personas list")


def _unique_run_dir(runs_root: Path, slug: str) -> Path:
    target = runs_root / slug
    n = 2
    while target.exists():
        target = runs_root / f"{slug}-v{n}"
        n += 1
    return target


def _to_steps(pitch: Any) -> list[str]:
    if isinstance(pitch, str):
        return [pitch]
    return [str(s) for s in pitch] if isinstance(pitch, list) else []


def _slug_from_sentence(sentence: str) -> str:
    words = re.findall(r"[a-z0-9]+", sentence.lower())
    slug = "-".join(words[:4]) if words else "run"
    return slug


PLACEHOLDER_RE = re.compile(r"\[(name|game|platform|company|your|insert|link|date|title)[^\]]*\]",
                            re.IGNORECASE)
SPAM_TELL_RE = re.compile(
    r"\b(bumping|circling back|did you (get|receive) my|just following up|just wanted to "
    r"follow up|checking in|touching base|just checking)\b", re.IGNORECASE)


def validate_pitch(pitch: Any, mode: str, is_draft: bool) -> list[str]:
    """Strict checks on a DRAFT pitch - placeholders, spam tells, missing subjects.

    For real user copy these only warn; for a model draft they gate the brief and
    trigger a repair loop.
    """
    steps = _to_steps(pitch)
    issues: list[str] = []
    if not steps:
        issues.append("the pitch is empty")
        return issues
    if is_draft:
        if mode == "email" and not 2 <= len(steps) <= 4:
            issues.append(f"email draft should be ~3 sequence steps, got {len(steps)}")
        elif mode == "dm" and not 2 <= len(steps) <= 4:
            issues.append(f"DM draft should be 2-4 messages, got {len(steps)}")
    for i, step in enumerate(steps, 1):
        if PLACEHOLDER_RE.search(step):
            issues.append(f"step {i}: bracketed placeholder like [name] - write concrete wording")
        if SPAM_TELL_RE.search(step):
            issues.append(f"step {i}: spam-tell phrasing ('just bumping this', 'circling back')")
        if mode == "email" and not re.match(r"\s*subject\s*:", step, re.IGNORECASE):
            issues.append(f"step {i}: email step missing its own 'Subject:' line")
    if mode == "email" and any(re.search(r"(?im)^\s*subject:\s*re\s*:", s) for s in steps):
        issues.append("a follow-up subject fakes a reply thread with 'Re:'")
    return issues


def validate_brief(brief: dict) -> list[str]:
    """User-facing warnings for anything that would poison the run."""
    norm = _resolve_aggregate().normalize_brief(brief)
    return validate_pitch(brief.get("pitch"), norm.get("mode", "dm"),
                          bool(brief.get("pitch_is_draft")))


def _require(norm: dict, run_dir: Path) -> None:
    if not norm.get("pitch_steps"):
        raise LLMError(f"{run_dir / 'brief.json'} has no pitch steps - run `crowdflow new` "
                       "with a sentence or add a pitch to the brief")
    if not norm.get("audience"):
        raise LLMError(f"{run_dir / 'brief.json'} has no audience description")


# --- model calls ---------------------------------------------------------------


def new_run(client: Client, sentence: str, slug: str | None = None,
            runs_root: str | Path = "runs",
            settings: settings_mod.Settings | None = None) -> tuple[Path, dict]:
    s = _load_settings(settings)
    runs_root = Path(runs_root)
    brief = client.chat_json(prompts.build_brief_messages(sentence),
                             temperature=s.get("brief", "temperature", 0.6),
                             max_tokens=s.get("brief", "max_tokens", 4000))
    if not isinstance(brief, dict):
        raise LLMError("brief generation returned something that is not an object")
    brief["pitch"] = _to_steps(brief.get("pitch"))

    brief["slug"] = slug or brief.get("slug") or _slug_from_sentence(sentence)
    run_dir = _unique_run_dir(runs_root, str(brief["slug"]))
    run_dir.mkdir(parents=True, exist_ok=True)

    def apply_realism() -> None:
        # A configured realism budget overrides the model's channel guess so both the
        # per-persona budget and the aggregate report measure against the same numbers.
        if s.has("realism"):
            mode = str((brief.get("channel") or {}).get("mode") or "dm")
            rates = s.get("realism", mode) or {}
            ch = brief.setdefault("channel", {})
            if rates.get("open"):
                ch["expected_open"] = rates["open"]
            if rates.get("reply"):
                ch["expected_reply"] = rates["reply"]

    # Repair loop: a draft pitch with placeholders or spam tells would poison the
    # whole run, so feed the failures back and try again before accepting it.
    if brief.get("pitch_is_draft"):
        attempts = s.get("brief", "repair_attempts", 5)
        for attempt in range(attempts):
            norm = _resolve_aggregate().normalize_brief(brief)
            issues = validate_pitch(brief["pitch"], norm.get("mode", "dm"), True)
            if not issues:
                break
            if attempt == attempts - 1:
                # Save what we have so the user can finish it by hand instead of
                # starting over - `crowdflow personas <run>` works after edits.
                apply_realism()
                _write_json(run_dir / "brief.json", brief)
                raise LLMError(
                    f"the model could not produce a clean draft pitch after {attempts} "
                    "tries: "
                    + "; ".join(issues)
                    + f". A best-effort brief is at {run_dir / 'brief.json'} - "
                    "replace the bracketed placeholders yourself, then rerun "
                    "`crowdflow personas`.")
            brief = client.chat_json(
                prompts.build_brief_messages(sentence, correction="; ".join(issues)),
                temperature=s.get("brief", "temperature", 0.6),
                max_tokens=s.get("brief", "max_tokens", 4000))
            if not isinstance(brief, dict):
                raise LLMError("brief repair returned something that is not an object")
            brief["pitch"] = _to_steps(brief.get("pitch"))

    apply_realism()
    _write_json(run_dir / "brief.json", brief)
    return run_dir, brief


def generate_personas(client: Client, run_dir: Path, overwrite: bool = False,
                      settings: settings_mod.Settings | None = None) -> int:
    s = _load_settings(settings)
    brief = load_brief(run_dir)
    norm = _resolve_aggregate().normalize_brief(brief)
    _require(norm, run_dir)
    out_path = run_dir / "personas.json"
    if out_path.exists() and not overwrite:
        raise LLMError(f"{out_path} already exists - use --overwrite to regenerate")
    kwargs = {}
    if s.has("personas"):
        if s.get("personas", "count"):
            kwargs["count"] = s.get("personas", "count")
        kwargs["attention_range"] = s.get("personas", "attention_range")
        kwargs["axes"] = s.get("personas", "axes")
    data = client.chat_json(
        prompts.build_personas_messages(norm, **kwargs),
        temperature=s.get("personas", "temperature", 1.0),
        max_tokens=s.get("personas", "max_tokens", 8000))
    personas = data.get("personas") if isinstance(data, dict) else data
    if not isinstance(personas, list) or not personas:
        raise LLMError("persona generation returned no personas - retry")
    _write_json(out_path, {"personas": personas})
    return len(personas)


def _used_counts(collected: list[dict]) -> tuple[int, int]:
    """(replied, engaged) across the reactions gathered so far.

    Matches aggregate.py's realism inputs: replied = any step has a verbal
    response; engaged = step 1 was engaged or skimming.
    """
    replied = engaged = 0
    for row in collected:
        steps = row.get("steps") or []
        if any(str(s.get("verbal_response") or "").strip() for s in steps):
            replied += 1
        first = next((s for s in steps if not s.get("no_response")), None)
        if first and str(first.get("engagement", "")).lower() in ("engaged", "skimming"):
            engaged += 1
    return replied, engaged


def _budget_hint(norm: dict, total: int, used_replied: int, used_engaged: int) -> str | None:
    mode = norm.get("mode", "dm")
    ch = norm.get("channel") or {}
    base = _resolve_aggregate().BASE_RATES.get(mode,
                                               _resolve_aggregate().BASE_RATES["dm"])
    lo_o, hi_o = ch.get("expected_open") or base["open"]
    lo_r, hi_r = ch.get("expected_reply") or base["reply"]
    target_o = max(1, int(round(total * (lo_o + hi_o) / 2)))
    target_r = max(1, int(round(total * (lo_r + hi_r) / 2)))
    remain_o = max(0, target_o - used_engaged)
    remain_r = max(0, target_r - used_replied)
    return (
        f"Real base rates for this channel: roughly {lo_o:.0%}-{hi_o:.0%} of people meaningfully "
        f"engage and {lo_r:.0%}-{hi_r:.0%} actually reply. For this run of {total} that targets "
        f"about {target_o} engaging and {target_r} replying. Remaining after the personas before "
        f"this one: {remain_o} engage / {remain_r} reply. If a budget is exhausted, this persona "
        f"is a silent case - still record full internal_thoughts and any objection."
    )


def _simulate_one(client: Client, norm: dict, persona: dict, index: int, total: int,
                  budget: str | None, temperature: float = 0.9,
                  max_tokens: int = 6000) -> dict:
    messages = prompts.build_simulation_messages(norm, persona, index, total, budget)
    data = client.chat_json(messages, temperature=temperature, max_tokens=max_tokens)
    if not isinstance(data, dict):
        raise LLMError("simulation returned something that is not an object")
    steps = data.get("steps")
    if not isinstance(steps, list) or not steps:
        raise LLMError("simulation returned no steps")
    data.setdefault("persona", persona.get("name", "?"))
    return data


def _summarize(data: dict) -> str:
    steps = [s for s in (data.get("steps") or []) if not s.get("no_response")]
    if not steps:
        return "no response"
    last = steps[-1]
    eng = str(last.get("engagement") or "engaged")
    replied = any(str(s.get("verbal_response") or "").strip() for s in steps)
    readiness = last.get("purchase_readiness")
    tail = "replied" if replied else eng
    return f"{tail} (readiness {readiness}/10)"


def _append_line(path: Path, data: dict) -> None:
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(data, ensure_ascii=True) + "\n")


def _progress_line(data: dict, index: int, total: int) -> str:
    steps = [s for s in (data.get("steps") or []) if not s.get("no_response")]
    replied = any(str(s.get("verbal_response") or "").strip() for s in steps)
    status = "replied" if replied else _summarize(data)
    color = "green" if replied else "gray"
    return (f"  [{index}/{total}] {colored(str(data.get('persona', '?')), 'cyan')} - "
            f"{colored(status, color)}")


def simulate(client: Client, run_dir: Path, parallel: int = 1,
             overwrite: bool = False,
             settings: settings_mod.Settings | None = None) -> tuple[int, int]:
    s = _load_settings(settings)
    temperature = s.get("simulation", "temperature", 0.9)
    max_tokens = s.get("simulation", "max_tokens", 6000)
    brief = load_brief(run_dir)
    norm = _resolve_aggregate().normalize_brief(brief)
    _require(norm, run_dir)
    personas = load_personas(run_dir)
    if not personas:
        raise LLMError(f"{run_dir} has no personas.json - run `crowdflow personas` first")
    out_path = run_dir / "reactions.jsonl"
    if out_path.exists() and not overwrite:
        raise LLMError(
            f"{out_path} already exists - use --overwrite to rerun, or copy the run dir "
            "and `crowdflow compare` to diff against it")
    if overwrite:
        out_path.unlink(missing_ok=True)

    total = len(personas)
    collected: list[dict] = []
    failed: list[tuple[str, str]] = []
    lock = threading.Lock()

    def finish(data: dict) -> None:
        with lock:
            _append_line(out_path, data)
            collected.append(data)

    def run_one(persona: dict, index: int, budget: str | None) -> None:
        try:
            data = _simulate_one(client, norm, persona, index, total, budget,
                                 temperature=temperature, max_tokens=max_tokens)
        except Exception as exc:  # network / parse errors are user-facing
            failed.append((persona.get("name", "?"), str(exc)))
            print(colored(f"  [{index}/{total}] {persona.get('name', '?')} FAILED: {exc}",
                          "red"), file=sys.stderr)
            return
        finish(data)
        print(_progress_line(data, index, total))

    print(colored(f"Simulating {total} personas against "
                  f"{norm['channel'].get('name', norm['mode'])}...", "cyan", bold=True))
    if parallel <= 1:
        for i, persona in enumerate(personas, 1):
            replied, engaged = _used_counts(collected)
            run_one(persona, i, _budget_hint(norm, total, replied, engaged))
    else:
        with ThreadPoolExecutor(max_workers=parallel) as ex:
            futures = {
                ex.submit(_simulate_one, client, norm, p, i, total, None,
                          temperature=temperature, max_tokens=max_tokens): (i, p)
                for i, p in enumerate(personas, 1)
            }
            for future in as_completed(futures):
                index, persona = futures[future]
                try:
                    data = future.result()
                except Exception as exc:
                    failed.append((persona.get("name", "?"), str(exc)))
                    print(colored(f"  [{index}/{total}] {persona.get('name', '?')} "
                                  f"FAILED: {exc}", "red"), file=sys.stderr)
                    continue
                with lock:
                    _append_line(out_path, data)
                    collected.append(data)
                print(_progress_line(data, index, total))

    print(colored(f"Done: {total - len(failed)}/{total} simulated.", "green"))
    if failed:
        print(colored(f"  {len(failed)} failed: {failed[:3]}", "yellow"), file=sys.stderr)
    return total, len(failed)


# --- scoring / rendering (bundled skill scripts, run unchanged) -----------------


def run_cmd(argv: list[str]) -> str:
    env = {**os.environ, "PYTHONUTF8": "1"}
    proc = subprocess.run(argv, capture_output=True, text=True, encoding="utf-8",
                          env=env)
    out = (proc.stdout or "") + (proc.stderr or "")
    if proc.returncode != 0:
        raise LLMError(out.strip() or "command failed")
    return out


def _scripts() -> Path:
    if not SCRIPTS_DIR:
        raise LLMError(_scripts_error)
    return SCRIPTS_DIR


def report(run_dir: Path) -> str:
    scripts = _scripts()
    output = run_cmd([sys.executable, str(scripts / "aggregate.py"), str(run_dir)])
    run_cmd([sys.executable, str(scripts / "threads.py"), str(run_dir)])
    return output


def compare(run_a: Path, run_b: Path) -> str:
    scripts = _scripts()
    return run_cmd([sys.executable, str(scripts / "compare.py"), str(run_a),
                    str(run_b)])


def load_existing_brief(path: Path) -> tuple[Path, dict]:
    """Bring an existing brief file into a run directory."""
    brief = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(brief, dict):
        raise LLMError(f"{path} is not a JSON object")
    brief["slug"] = brief.get("slug") or _slug_from_sentence(str(brief.get("audience", "")))
    brief["pitch"] = _to_steps(brief.get("pitch"))
    runs_root = path.parent if path.parent.name == "runs" else Path("runs")
    run_dir = _unique_run_dir(runs_root, str(brief["slug"]))
    run_dir.mkdir(parents=True, exist_ok=True)
    _write_json(run_dir / "brief.json", brief)
    return run_dir, brief


# --- local hosting -------------------------------------------------------------


def serve_run(run_dir: Path, port: int = 0, open_browser: bool = True) -> int:
    """Serve a run directory over HTTP and open threads.html in the browser.

    Blocks until Ctrl-C, then shuts the server down cleanly. Uses an
    auto-assigned localhost port unless `port` is given.
    """
    import functools
    import http.server
    import webbrowser

    run_dir = Path(run_dir).resolve()

    class _QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, fmt, *args):  # keep the terminal clean
            pass

    handler = functools.partial(_QuietHandler, directory=str(run_dir))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    try:
        url = f"http://127.0.0.1:{httpd.server_address[1]}/threads.html"
        if open_browser and sys.stdout.isatty():
            try:
                webbrowser.open(url)
            except Exception:
                pass
        print(colored(f"hosting {run_dir.name}", "cyan", bold=True))
        print(colored(f"  {url}", "cyan", bold=True))
        print(colored("  press Ctrl-C to stop hosting", "gray", dim=True))
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


# --- run context (for talking to the model about a run) ------------------------


def _read_json_optional(path: Path) -> dict | list | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def build_chat_context(run_dir: Path) -> str:
    """Build a compact, grounded snapshot of a run for the chat system prompt."""
    run_dir = Path(run_dir)
    brief = _read_json_optional(run_dir / "brief.json")
    report = _read_json_optional(run_dir / "report.json")
    if not brief and not isinstance(report, dict):
        raise LLMError(
            f"no brief.json or report.json in {run_dir} - "
            f"run `crowdflow report {run_dir.name}` first"
        )

    out: list[str] = []
    if isinstance(brief, dict) and brief:
        out.append("BRIEF")
        for line in prompts.render_brief(brief).splitlines():
            out.append("  " + line)

    if isinstance(report, dict) and report:
        out.append("")
        out.append("REPORT SNAPSHOT")
        rate = report.get("conversion_rate")
        exp = report.get("expected_conversion_rate")
        conv = f"{rate:.0%}" if isinstance(rate, (int, float)) else "n/a"
        if isinstance(exp, (int, float)):
            conv += f" (expected {exp:.0%})"
        out.append(f"  run {report.get('run', '?')} | {report.get('mode', 'dm')} | "
                   f"n={report.get('n', '?')} | {report.get('n_steps', '?')} step(s) | "
                   f"conv {conv}")
        if report.get("goal"):
            out.append(f"  goal: {report['goal']}")
        headline = report.get("headline") or {}
        if headline.get("summary"):
            out.append(f"  headline: {headline['summary']}")
        if headline.get("do_this_first"):
            out.append(f"  do this first: {headline['do_this_first']}")
        for d in (report.get("diagnosis") or []):
            if d.get("kind"):
                out.append(f"  verdict {d['kind']}: {d.get('headline', '')}")
        leak = report.get("leak") or {}
        if leak:
            out.append(f"  biggest leak: step {leak.get('after_step')}: "
                       f"{leak.get('from')} opened -> {leak.get('to')} "
                       f"({leak.get('lost')} dropped)")

        cc = report.get("cause_coverage") or {}
        if cc:
            out.append("")
            out.append("ROOT CAUSES (how many objections per cause)")
            for key in sorted(cc):
                out.append(f"  {key}: {cc[key]}")

        objs = report.get("objections") or []
        if objs:
            out.append("")
            out.append(f"OBJECTIONS ({len(objs)}) - [impact] cause | label | verbatim")
            for o in objs:
                verb = (o.get("verbatim") or "").replace("\n", " ")
                pers = o.get("personas") or []
                who = ", ".join(map(str, pers[:3]))
                if len(pers) > 3:
                    who += " ..."
                out.append(
                    f"  [{o.get('impact', '?')}] {o.get('cause', '?')} | "
                    f"{o.get('label', '?')} | \"{verb[:180]}\" | "
                    f"{o.get('persona_count', '?')}x{(' by ' + who) if who else ''}"
                )

        tc = report.get("top_convince") or []
        if tc:
            out.append("")
            out.append("WHAT THEY SAID WOULD CHANGE THEIR MIND")
            for c in tc[:6]:
                verb = (c.get("verbatim") or c.get("label") or "").replace("\n", " ")
                out.append(f"  {c.get('persona_count', '?')}x \"{verb[:160]}\"")
        nw = report.get("nothing_would_convince") or []
        if nw:
            out.append("  nothing would convince: " + ", ".join(map(str, nw)))

        personas = report.get("personas") or []
        if personas:
            out.append("")
            out.append("PER-PERSON OUTCOMES")
            for p in personas:
                tail = ""
                if p.get("dropped_at_step"):
                    tail += f", dropped step {p['dropped_at_step']}"
                o = p.get("objections") or []
                if o:
                    tail += ' | "' + str(o[0]).replace("\n", " ")[:70] + '"'
                out.append(
                    f"  {p.get('persona', '?')}: {p.get('engagement', '?')} "
                    f"readiness={p.get('purchase_readiness', '?')}"
                    f"{tail}"
                )

    return "\n".join(out)
