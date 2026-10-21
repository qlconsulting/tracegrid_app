"""Command line interface for the Crowdflow CLI.

    crowdflow configure                # set API key, base URL, model (writes config)
    crowdflow configure --key sk-... --no-test
    crowdflow configure --show | --unset
    crowdflow config                   # show the effective API configuration
    crowdflow doctor                   # diagnose config, connectivity and install
    crowdflow new  "I'm pitching game developers to port their game, over email"
    crowdflow personas runs/game-port-email-v1
    crowdflow simulate runs/game-port-email-v1
    crowdflow report runs/game-port-email-v1
    crowdflow run   "I'm pitching ..."                # new + personas + simulate + report
    crowdflow run  -b brief.json                     # full pipeline from an existing brief
    crowdflow "cold email to indie studios"          # one-shot, condensed summary
    crowdflow report --full runs/game-port-email-v1  # dump the full text report too
    crowdflow serve runs/game-port-email-v1          # host threads.html, Ctrl-C to stop
    crowdflow chat  runs/game-port-email-v1          # ask the model about a run
    crowdflow chat  runs/game-port-email-v1 "why did TRUST hurt most?"
    crowdflow compare runs/v1 runs/v2

    Every report command ends by hosting threads.html locally and opening it
    in your browser; Ctrl-C stops the server (`--no-host` skips it).
"""

from __future__ import annotations

import argparse
import getpass
import json
import logging
import os
import sys
from pathlib import Path

from . import __version__
from . import config
from . import settings as settings_mod
from . import term
from .config import DEFAULTS, ENV_VARS, Config
from .llm import Client, LLMError
from . import pipeline
from . import prompts
from .term import colored

log = logging.getLogger("crowdflow")


def _add_common(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--key", help="API key (default: CROWDFLOW_API_KEY or config)")
    parser.add_argument("--base-url", help=f"OpenAI-compatible base URL (default: "
                                          f"{DEFAULTS['base_url']})")
    parser.add_argument("--model", help=f"model name (default: {DEFAULTS['model']})")


def _overrides(args) -> dict[str, str]:
    return {"api_key": getattr(args, "key", None),
            "base_url": getattr(args, "base_url", None),
            "model": getattr(args, "model", None)}


def _client(args) -> Client:
    cfg = Config.from_env(_overrides(args))
    return Client(cfg)


def _resolve_run(path: str, runs_root: str) -> Path:
    direct = Path(path)
    if direct.exists():
        return direct
    via_root = Path(runs_root) / path
    if via_root.exists():
        return via_root
    raise LLMError(f"could not find run `{path}` (looked at {direct} and {via_root})")


def _trunc(text: str, width: int) -> str:
    text = str(text)
    if len(text) <= width:
        return text
    return text[: max(0, width - 1)] + "..."


def _wrap(text: str, width: int) -> list[str]:
    """Wrap a paragraph into lines no longer than `width`, keeping code blocks
    and blank lines intact."""
    out: list[str] = []
    for para in str(text).splitlines():
        if not para.strip():
            out.append("")
            continue
        if para.lstrip().startswith(("  ", "|", "#", "```")):
            out.append(para)
            continue
        line = ""
        for word in para.split():
            if line and len(line) + 1 + len(word) > width:
                out.append(line)
                line = word
            else:
                line = f"{line} {word}".strip()
        if line:
            out.append(line)
    return out or [""]


def _prompt(prompt: str, default: str = "") -> str:
    try:
        value = input(prompt).strip()
    except EOFError:
        value = ""
    return value or default


def _prompt_secret(prompt: str) -> str:
    try:
        return getpass.getpass(prompt).strip()
    except (EOFError, KeyboardInterrupt):
        return ""


def _settings() -> settings_mod.Settings:
    return settings_mod.load_settings(os.environ.get("CROWDFLOW_SETTINGS"))


# --- init --------------------------------------------------------------------


def cmd_init(args) -> int:
    target = Path.cwd() / "config.json"
    if target.exists() and not args.force:
        print(term.warn(f"{target} already exists - use --force to overwrite"))
        return 1
    target.write_text(settings_mod.schema_text(), encoding="utf-8")
    print(term.ok(f"wrote {target}"))
    print(term.step("edit it, then rerun - invalid values are skipped with a warning, "
                    "and the next `run` uses your numbers."))
    return 0


# --- configure ---------------------------------------------------------------


def cmd_configure(args) -> int:
    if args.show:
        cfg = Config.from_env(_overrides(args))
        rows = [
            colored(f"{'base url':<11}", "gray", dim=True) + colored(cfg.base_url,
                                                                     "cyan", bold=True),
            colored(f"{'model':<11}", "gray", dim=True) + colored(cfg.model, "cyan", bold=True),
            colored(f"{'api key':<11}", "gray", dim=True) + (
                colored(cfg.masked_key(), "cyan", bold=True) if cfg.api_key
                else colored("(none)", "yellow")),
            colored(f"{'source':<11}", "gray", dim=True) + colored(config.config_source(),
                                                                   "gray", dim=True),
        ]
        print(term.box(rows, title="crowdflow configure", color="cyan"))
        return 0

    if args.unset:
        target = Path.cwd() / ".env" if args.local else config.user_config_file()
        config.clear_config(path=target)
        if target.exists():
            print(term.warn(f"kept {target} but removed crowdflow settings"))
        else:
            print(term.warn(f"removed {target}"))
        return 0

    print(term.box(["Backtest cold outreach against a simulated crowd.",
                    "Defaults: DeepSeek chat at api.deepseek.com."],
                   title="crowdflow configure", color="cyan"))
    current = Config.from_env({})
    key = args.key or _prompt_secret("API key (blank keeps current): ")
    if not key and current.api_key:
        key = current.api_key
    base = args.base_url or _prompt(f"Base URL [{current.base_url}]: ") or current.base_url
    model = args.model or _prompt(f"Model [{current.model}]: ") or current.model
    if not key:
        print(term.warn("no API key given - nothing saved."))
        return 1

    if not args.no_test:
        probe = Config(key, base, model)
        with term.Spinner("testing connection..."):
            ok, detail = Client(probe).test()
        if not ok:
            print(term.err(f"connection test failed: {detail}"))
            if _prompt("save anyway? [y/N] ").lower() != "y":
                return 1
        else:
            print(term.ok(f"connection OK ({detail})"))

    target = Path.cwd() / ".env" if args.local else config.user_config_file()
    config.write_config({"api_key": key, "base_url": base, "model": model}, path=target)
    print(term.ok(f"wrote {target}"))
    print(term.info("the config file lives outside the repo, so it cannot be committed."))
    return 0


# --- config / doctor ---------------------------------------------------------


def cmd_config(args) -> int:
    cfg = Config.from_env(_overrides(args))
    if getattr(args, "json", False):
        print(json.dumps({
            "base_url": cfg.base_url,
            "model": cfg.model,
            "api_key": cfg.masked_key() if cfg.api_key else None,
            "source": config.config_source(),
        }, indent=2))
        return 0 if cfg.api_key else 1
    rows = [
        colored(f"{'base url':<11}", "gray", dim=True) + colored(cfg.base_url,
                                                                 "cyan", bold=True),
        colored(f"{'model':<11}", "gray", dim=True) + colored(cfg.model, "cyan", bold=True),
        colored(f"{'api key':<11}", "gray", dim=True) + (
            colored(cfg.masked_key(), "cyan", bold=True) if cfg.api_key
            else colored("(none)", "yellow")),
        colored(f"{'source':<11}", "gray", dim=True) + colored(config.config_source(),
                                                               "gray", dim=True),
    ]
    print(term.box(rows, title="crowdflow config", color="cyan"))
    if not cfg.api_key:
        print(term.warn("run `crowdflow configure` or set CROWDFLOW_API_KEY."))
        return 1
    return 0


def _fit(text: str, width: int) -> str:
    text = str(text)
    if len(text) <= width:
        return text
    half = max(0, (width - 3) // 2)
    return text[:half] + "..." + text[-(width - 3 - half):]


def _check_line(ok: bool | None, name: str, detail: str, width: int = 100) -> str:
    detail = _fit(detail, max(20, width - 40))
    if ok is None:
        return "  " + colored(term.glyph("\u2022", "-") + " ", "gray", bold=True) + \
            f"{name:<28}{detail}"
    if ok:
        return "  " + colored(term.glyph("\u2714", "OK") + " ", "green", bold=True) + \
            f"{name:<28}{detail}"
    return "  " + colored(term.glyph("\u2718", "X") + " ", "red", bold=True) + \
        f"{name:<28}{detail}"


def cmd_doctor(args) -> int:
    checks: list[dict] = []
    lines: list[str] = []

    def add(name: str, ok: bool | None, detail: str) -> None:
        checks.append({"check": name, "ok": bool(ok) if ok is not None else None,
                       "detail": detail})
        if not args.json:
            lines.append(_check_line(ok, name, detail))

    print(term.title("crowdflow doctor"))
    add("python",
        sys.version_info >= (3, 9),
        f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}")
    try:
        import requests  # noqa: PLC0415
        add("requests", True, requests.__version__)
    except ImportError:
        add("requests", False, "not installed - run `pip install requests`")

    add("config file", True, str(config.user_config_file()))

    cfg = Config.from_env(_overrides(args))
    if not cfg.api_key:
        add("api key", False, "none set - run `crowdflow configure`")
    else:
        add("api key", True, cfg.masked_key())
        add("base url", True, cfg.base_url)
        add("model", True, cfg.model)
        try:
            client = Client(cfg)
            with term.Spinner("testing connection..."):
                ok, detail = client.test()
            add("connection", ok, detail)
            models = client.list_models()
            if models:
                if cfg.model in models:
                    add("model advertised", True, cfg.model)
                else:
                    add("model advertised", None,
                        f"{cfg.model} not advertised; listed: {', '.join(models[:5])}")
            else:
                add("model advertised", None, "endpoint does not list models - skipping")
            try:
                with term.Spinner(f"pinging {cfg.model}..."):
                    client.ping()
                add("model works", True, f"{cfg.model} replied")
            except LLMError as exc:
                add("model works", False, _fit(str(exc), 60))
        except LLMError as exc:
            add("connection", False, str(exc))

    add("scripts", bool(pipeline.SCRIPTS_DIR),
        str(pipeline.SCRIPTS_DIR) if pipeline.SCRIPTS_DIR
        else "scoring scripts not found (reinstall with `pip install .`)")

    runs_root = Path(args.runs_dir)
    try:
        runs_root.mkdir(parents=True, exist_ok=True)
        probe = runs_root / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        add("runs dir", True, str(runs_root))
    except OSError as exc:
        add("runs dir", False, str(exc))

    if args.json:
        print(json.dumps(checks, indent=2))
        return 1 if any(c["ok"] is False for c in checks) else 0

    print(term.box(lines, title="checks", color="gray", width=100))
    failing = [c for c in checks if c["ok"] is False]
    print()
    if failing:
        print(term.err(f"{len(failing)} check(s) failing."))
        return 1
    print(term.ok("all checks pass."))
    return 0


# --- pipeline commands -------------------------------------------------------


def cmd_new(args) -> int:
    client = _client(args)
    with term.Spinner("expanding your sentence into a brief..."):
        run_dir, brief = pipeline.new_run(client, args.sentence, args.slug, args.runs_dir,
                                          _settings())
    ch = brief.get("channel") or {}
    rows = [
        colored(f"{'audience':<10}", "gray", dim=True) + _trunc(brief.get("audience", ""), 52),
        colored(f"{'channel':<10}", "gray", dim=True) + f"{ch.get('name')} ({ch.get('mode')})",
        colored(f"{'goal':<10}", "gray", dim=True) + _trunc(brief.get("goal", ""), 52),
    ]
    if brief.get("public_presence"):
        rows.append(colored(f"{'presence':<10}", "gray", dim=True) +
                    _trunc(brief["public_presence"], 52))
    print()
    print(term.box(rows, title=f"brief {term.dot()} {run_dir.name}", color="cyan"))
    if brief.get("pitch"):
        print()
        print(term.section("pitch", color="yellow"))
        for i, step in enumerate(brief["pitch"], 1):
            print(f"  {colored(f'{i}.', 'cyan', bold=True)} {step}")
    note = prompts.build_draft_note(brief)
    if note:
        print()
        print(term.warn(note))
    for issue in pipeline.validate_brief(brief):
        print(term.warn(issue))
    print(term.ok(f"wrote {run_dir / 'brief.json'}"))
    print(term.step("next: `crowdflow personas <run>` to cast the audience, or edit "
                    "brief.json (add known_objections, swap in real copy) first."))
    return 0


def cmd_personas(args) -> int:
    client = _client(args)
    run_dir = _resolve_run(args.run, args.runs_dir)
    with term.Spinner(f"casting personas for {run_dir.name}..."):
        count = pipeline.generate_personas(client, run_dir, args.overwrite, _settings())
    print(term.ok(f"wrote {count} personas to {run_dir / 'personas.json'}"))
    print(term.step("next: `crowdflow simulate <run>`"))
    return 0


def cmd_simulate(args) -> int:
    client = _client(args)
    run_dir = _resolve_run(args.run, args.runs_dir)
    s = _settings()
    parallel = args.parallel or s.get("simulation", "parallel", 1)
    print(term.section(f"simulating {run_dir.name}", color="cyan"))
    total, failed = pipeline.simulate(client, run_dir, parallel, args.overwrite, s)
    if failed == total:
        print(term.err("every persona failed - check the API key/base url with "
                       "`crowdflow config`"), file=sys.stderr)
        return 1
    if failed:
        print(term.warn("some personas failed - rerun with --overwrite to retry them"),
              file=sys.stderr)
    print(term.step("next: `crowdflow report <run>`"))
    return 0


def _dashboard(run_dir: Path) -> str:
    path = run_dir / "report.json"
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    gray = lambda t: colored(str(t), "gray", dim=True)
    rows = []
    n = d.get("n", 0)
    rows.append(f"{gray('audience')}  {n} people {term.dot()} {d.get('mode', 'dm')} "
                f"{term.dot()} {d.get('n_steps', 0)} step(s)")
    goal = _trunc(d.get("goal", ""), 44)
    rows.append(f"{gray('goal')}     {goal}")
    rate = d.get("conversion_rate")
    exp = d.get("expected_conversion_rate")
    conv = f"{rate:.0%}" if rate is not None else "n/a"
    line = f"{gray('conv')}     {colored(conv, 'green' if rate else 'gray', bold=True)}"
    if exp is not None:
        line += f"  (expected {exp:.0%})"
    rows.append(line)
    obj = d.get("objections") or []
    causes = len(d.get("cause_coverage") or {})
    rows.append(f"{gray('object')}   {len(obj)} objection(s) {term.dot()} "
                f"{causes} root cause(s)")
    worst = d.get("worst_objection") or {}
    if worst:
        impact = worst.get("impact") or ""
        badge = colored(f"[{impact}]",
                        "red" if impact == "KILLER" else "yellow", bold=True)
        rows.append(f"{gray('worst')}    {badge} {_trunc(worst.get('label', '?'), 40)} "
                    f"({worst.get('cause', '')})")
    leak = d.get("leak") or {}
    if leak:
        rows.append(f"{gray('leak')}     step {leak.get('after_step')}: "
                    f"{leak.get('from')} opened -> {leak.get('to')} "
                    f"({leak.get('lost')} dropped)")
    realism = d.get("realism") or {}
    if realism.get("optimistic"):
        rows.append(f"{gray('realism')}  {colored('optimistic', 'yellow', bold=True)} - "
                    "trust the objections over the rates")
    elif realism.get("optimistic") is False:
        rows.append(f"{gray('realism')}  {colored('conservative', 'cyan', bold=True)} - "
                    "real rates are likely better")
    diag = d.get("diagnosis") or []
    if diag:
        top = diag[0]
        rows.append(f"{gray('verdict')}  {colored(top.get('kind', ''), 'cyan', bold=True)}: "
                    f"{_trunc(top.get('headline', ''), 40)}")
    return term.box(rows, title=f"{run_dir.name} {term.dot()} run summary", color="cyan")


def _strip_wrote_lines(output: str) -> str:
    keep = [ln for ln in output.splitlines()
            if not ln.strip().lower().startswith("wrote ")]
    return "\n".join(keep).strip() + "\n"


def _host_report(run_dir: Path, args) -> int:
    """Host threads.html on a local server and block until Ctrl-C."""
    if getattr(args, "no_host", False):
        print(term.step(f"view the run any time: `crowdflow serve {run_dir.name}`"))
        return 0
    print()
    return pipeline.serve_run(run_dir, open_browser=not getattr(args, "no_browser", False))


def cmd_report(args) -> int:
    run_dir = _resolve_run(args.run, args.runs_dir)
    print(term.section(f"report {term.dot()} {run_dir.name}", color="cyan"))
    output = pipeline.report(run_dir)
    summary = _dashboard(run_dir)
    if summary:
        print(summary)
    if getattr(args, "full", False):
        if summary:
            print()
        print(_strip_wrote_lines(output))
    print(term.ok(f"wrote {run_dir / 'report.json'}"))
    return _host_report(run_dir, args)


def cmd_serve(args) -> int:
    run_dir = _resolve_run(args.run, args.runs_dir)
    print(term.section(f"serve {term.dot()} {run_dir.name}", color="cyan"))
    return pipeline.serve_run(run_dir, port=args.port,
                              open_browser=not args.no_browser)


def cmd_chat(args) -> int:
    client = _client(args)
    run_dir = _resolve_run(args.run, args.runs_dir)
    context = pipeline.build_chat_context(run_dir)
    print(term.section(f"chat {term.dot()} {run_dir.name}", color="cyan"))
    messages = [{"role": "system", "content": prompts.CHAT_SYSTEM.format(context=context)}]
    if args.question is None:
        print(term.info("ask anything about this run - `exit`, `quit` or Ctrl-C to leave"))
    question = args.question
    while True:
        if question is None:
            try:
                question = input(colored("you > ", "cyan", bold=True)).strip()
            except (EOFError, KeyboardInterrupt):
                print()
                break
            if not question:
                question = None
                continue
            if question.lower() in ("exit", "quit", "/exit", "/quit"):
                break
        messages.append({"role": "user", "content": question})
        with term.Spinner("thinking..."):
            answer = client.chat(messages, temperature=args.temperature,
                                 max_tokens=args.max_tokens)
        lines = _wrap(answer, 58)
        print(term.box(lines, title=f"crowdflow {term.dot()} {run_dir.name}",
                       color="cyan"))
        messages.append({"role": "assistant", "content": answer})
        question = None
        if args.question is not None:
            break
    return 0


def cmd_compare(args) -> int:
    a = _resolve_run(args.run_a, args.runs_dir)
    b = _resolve_run(args.run_b, args.runs_dir)
    print(term.section(f"compare {term.dot()} {a.name} vs {b.name}", color="cyan"))
    print(pipeline.compare(a, b))
    return 0


def _resolve_target(args, client, s) -> tuple[Path, dict]:
    """Resolve a `run`-style target into (run_dir, brief): an existing run,
    a loaded -b brief, or a fresh one-shot sentence."""
    if args.brief:
        run_dir, brief = pipeline.load_existing_brief(Path(args.brief))
        return run_dir, brief
    if args.target:
        try:
            run_dir = _resolve_run(args.target, args.runs_dir)
            return run_dir, pipeline.load_brief(run_dir)
        except LLMError:
            pass
        with term.Spinner("expanding your sentence into a brief..."):
            run_dir, brief = pipeline.new_run(client, args.target, args.slug,
                                              args.runs_dir, s)
        return run_dir, brief
    raise LLMError("give a sentence, an existing run, or -b brief.json")


def cmd_run(args) -> int:
    client = _client(args)
    s = _settings()
    parallel = args.parallel or s.get("simulation", "parallel", 1)
    print(term.section("crowdflow run", color="cyan"))
    run_dir, brief = _resolve_target(args, client, s)
    if args.brief:
        print(term.ok(f"loaded {args.brief} -> {run_dir.name}"))
    else:
        print(term.ok(f"brief {run_dir.name}"))
    note = prompts.build_draft_note(brief)
    if note:
        print(term.warn(note))
    for issue in pipeline.validate_brief(brief):
        print(term.warn(issue))

    with term.Spinner(f"casting personas for {run_dir.name}..."):
        n = pipeline.generate_personas(client, run_dir, args.overwrite, s)
    print(term.ok(f"{n} personas cast"))
    total, failed = pipeline.simulate(client, run_dir, parallel, args.overwrite, s)
    if failed == total:
        print(term.err("every persona failed - check `crowdflow config`"), file=sys.stderr)
        return 1
    if failed:
        print(term.warn("some personas failed - rerun with --overwrite to retry them"),
              file=sys.stderr)
    output = pipeline.report(run_dir)
    summary = _dashboard(run_dir)
    if summary:
        print(summary)
    if getattr(args, "full", False):
        if summary:
            print()
        print(_strip_wrote_lines(output))
    print(term.ok(f"report  : {run_dir / 'report.json'}"))
    print(term.ok(f"threads : {run_dir / 'threads.html'}"))
    return _host_report(run_dir, args)


# --- one-shot: `crowdflow "sentence"` (no subcommand) -------------------------


def _status(label: str) -> str:
    dots = "." * max(1, 44 - len(label))
    return f"  {label} {colored(dots, 'gray', dim=True)} " \
           f"{colored('done', 'green', bold=True)}"


def _one_shot_stats(run_dir: Path) -> str:
    path = run_dir / "report.json"
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    n = d.get("n", 0)
    realism = d.get("realism") or {}
    opened = realism.get("opened", 0)
    replied = realism.get("replied", 0)
    booked = d.get("conversions", 0) or 0
    objs = len(d.get("objections") or [])
    themes = len([c for c in (d.get("cause_coverage") or {}).values() if c])
    diag = d.get("diagnosis") or []
    root = diag[0].get("kind", "no clear root cause") if diag else "no clear root cause"

    def num(value: int) -> str:
        return colored(f"{value}/{n}", "green" if value else "gray", bold=True)

    line1 = f"  opened {num(opened)} replied {num(replied)} booked {num(booked)}"
    line2 = (f"  {colored(str(objs), 'cyan', bold=True)} objections -> "
             f"{colored(str(themes), 'cyan', bold=True)} themes -> "
             f"{colored(root, 'yellow', bold=True)}. opening report")
    return line1 + "\n" + line2


def cmd_oneshot(args) -> int:
    client = _client(args)
    s = _settings()
    parallel = args.parallel or s.get("simulation", "parallel", 1)
    run_dir, brief = _resolve_target(args, client, s)
    if args.brief:
        print(term.ok(f"loaded {args.brief} -> {run_dir.name}"))
    note = prompts.build_draft_note(brief)
    if note:
        print(term.warn(note))

    with term.Spinner(f"casting buyers for {run_dir.name}..."):
        n = pipeline.generate_personas(client, run_dir, args.overwrite, s)
    print(_status(f"built {n} buyers who look like your list"))
    total, failed = pipeline.simulate(client, run_dir, parallel, args.overwrite, s)
    if failed == total:
        print(term.err("every persona failed - check `crowdflow config`"), file=sys.stderr)
        return 1
    if failed:
        print(term.warn(f"{failed} personas failed - rerun with --overwrite"),
              file=sys.stderr)
    print(_status("sent your pitch, read every reply"))
    output = pipeline.report(run_dir)
    stats = _one_shot_stats(run_dir)
    if stats:
        print()
        print(stats)
    if getattr(args, "full", False):
        if stats:
            print()
        print(_strip_wrote_lines(output))
    return _host_report(run_dir, args)


# --- parser ------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="crowdflow",
        description="Backtest cold outreach against a simulated crowd, using any "
                    "OpenAI-compatible API.",
    )
    ap.add_argument("--version", action="version", version=f"crowdflow {__version__}")
    ap.add_argument("--runs-dir", default=None,
                    help="where runs live (default: settings.runs_dir or runs/)")
    ap.add_argument("--settings", dest="settings_file", metavar="PATH",
                    help="path to a config.json of pipeline settings "
                         "(default: ./config.json, then the user config dir)")
    ap.add_argument("--config", dest="config_file", metavar="PATH",
                    help="read/write API config from PATH (default: platform user config)")
    ap.add_argument("--color", choices=["auto", "always", "never"], default="auto",
                    help="force terminal colors (default: auto)")
    ap.add_argument("-v", "--verbose", action="store_true",
                    help="debug logging to stderr and the log file")
    sub = ap.add_subparsers(dest="command", required=True)

    p = sub.add_parser("init", help="scaffold a config.json of pipeline settings")
    p.add_argument("--force", action="store_true", help="overwrite an existing config.json")
    p.set_defaults(func=cmd_init)

    p = sub.add_parser("configure", help="set the API key, base URL and model")
    p.add_argument("--key", help="API key (otherwise prompted)")
    p.add_argument("--base-url", help="OpenAI-compatible base URL")
    p.add_argument("--model", help="model name")
    p.add_argument("--show", action="store_true", help="show the effective config")
    p.add_argument("--unset", action="store_true", help="remove the stored config")
    p.add_argument("--local", action="store_true",
                   help="write ./.env instead of the user config file")
    p.add_argument("--no-test", action="store_true",
                   help="skip the connection test before saving")
    p.set_defaults(func=cmd_configure)

    p = sub.add_parser("setup", help="(alias for configure)")
    p.add_argument("--key", help="API key (otherwise prompted)")
    p.add_argument("--base-url")
    p.add_argument("--model")
    p.add_argument("--local", action="store_true")
    p.add_argument("--no-test", action="store_true")
    p.set_defaults(func=cmd_configure)

    p = sub.add_parser("config", help="show the effective API configuration")
    _add_common(p)
    p.add_argument("--json", action="store_true", help="machine-readable output")
    p.set_defaults(func=cmd_config)

    p = sub.add_parser("doctor", help="diagnose config, connectivity and install")
    p.add_argument("--json", action="store_true", help="machine-readable output")
    _add_common(p)
    p.set_defaults(func=cmd_doctor)

    p = sub.add_parser("new", help="expand one sentence into a run brief")
    p.add_argument("sentence", help="one sentence: audience, offer, channel")
    p.add_argument("--slug")
    _add_common(p)
    p.set_defaults(func=cmd_new)

    p = sub.add_parser("personas", help="cast the audience for a run")
    p.add_argument("run", help="run directory or slug")
    p.add_argument("--overwrite", action="store_true")
    _add_common(p)
    p.set_defaults(func=cmd_personas)

    p = sub.add_parser("simulate", help="walk each persona through the pitch")
    p.add_argument("run", help="run directory or slug")
    p.add_argument("--parallel", type=int, default=None,
                   help="personas in flight (default: settings.simulation.parallel)")
    p.add_argument("--overwrite", action="store_true")
    _add_common(p)
    p.set_defaults(func=cmd_simulate)

    p = sub.add_parser("report", help="score the run and render threads.html")
    p.add_argument("run", help="run directory or slug")
    p.add_argument("--full", action="store_true",
                   help="also print the full text report in the terminal")
    p.add_argument("--no-host", action="store_true",
                   help="do not host threads.html (skip the local server)")
    _add_common(p)
    p.set_defaults(func=cmd_report)

    p = sub.add_parser("serve", help="host threads.html locally and open it in the browser")
    p.add_argument("run", help="run directory or slug")
    p.add_argument("--port", type=int, default=0,
                   help="local port (default: auto-assigned)")
    p.add_argument("--no-browser", action="store_true", help="print the URL only")
    _add_common(p)
    p.set_defaults(func=cmd_serve)

    p = sub.add_parser("chat", help="talk to the model about a run")
    p.add_argument("run", help="run directory or slug")
    p.add_argument("question", nargs="?",
                   help="one-off question; omit for an interactive session")
    p.add_argument("--temperature", type=float, default=0.4,
                   help="answer temperature (default: 0.4)")
    p.add_argument("--max-tokens", type=int, default=2000,
                   help="max tokens per answer (default: 2000)")
    _add_common(p)
    p.set_defaults(func=cmd_chat)

    p = sub.add_parser("compare", help="diff the objection maps of two runs")
    p.add_argument("run_a")
    p.add_argument("run_b")
    _add_common(p)
    p.set_defaults(func=cmd_compare)

    p = sub.add_parser("run", help="full pipeline: brief -> personas -> simulate -> report")
    p.add_argument("target", nargs="?",
                   help="one-sentence description, or an existing run directory to continue")
    p.add_argument("-b", "--brief", help="start from an existing brief.json instead")
    p.add_argument("--slug")
    p.add_argument("--parallel", type=int, default=None,
                   help="personas in flight (default: settings.simulation.parallel)")
    p.add_argument("--overwrite", action="store_true")
    p.add_argument("--full", action="store_true",
                   help="also print the full text report in the terminal")
    p.add_argument("--no-host", action="store_true",
                   help="do not host threads.html (skip the local server)")
    _add_common(p)
    p.set_defaults(func=cmd_run)

    p = sub.add_parser("oneshot", help=argparse.SUPPRESS)
    p.add_argument("target", nargs="?",
                   help="one-sentence description, or an existing run directory to continue")
    p.add_argument("-b", "--brief", help="start from an existing brief.json instead")
    p.add_argument("--slug")
    p.add_argument("--parallel", type=int, default=None,
                   help="personas in flight (default: settings.simulation.parallel)")
    p.add_argument("--overwrite", action="store_true")
    p.add_argument("--full", action="store_true",
                   help="also print the full text report in the terminal")
    p.add_argument("--no-host", action="store_true",
                   help="do not host threads.html (skip the local server)")
    _add_common(p)
    p.set_defaults(func=cmd_oneshot)

    # argparse renders help=SUPPRESS as "==SUPPRESS==" here; drop the internal
    # subcommand's pseudo-action and pin the metavar so it vanishes from the
    # help text and usage line while still parsing.
    sub._choices_actions[:] = [a for a in sub._choices_actions
                               if getattr(a, "dest", None) != "oneshot"]
    sub.metavar = ("{init,configure,setup,config,doctor,new,personas,"
                   "simulate,report,serve,chat,compare,run}")

    return ap


def _setup_logging(verbose: bool) -> None:
    try:
        log_dir = config.user_config_dir() / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        handlers = [logging.FileHandler(config.log_file(), encoding="utf-8")]
    except OSError:
        handlers = []
    if verbose:
        handlers.append(logging.StreamHandler(sys.stderr))
    if not handlers:
        handlers.append(logging.NullHandler())
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=handlers,
    )


_SUBCOMMANDS = ("new", "run", "oneshot", "personas", "simulate", "report",
                "serve", "chat", "compare", "config", "configure", "init",
                "doctor", "help")
_VALUE_OPTS = {"--runs-dir", "--settings", "--config", "--color"}


def _pre_scan_argv(argv: list[str] | None) -> list[str]:
    """Turn a bare `crowdflow "sentence"` into the hidden `oneshot` subcommand
    so a first-positional that is not a known subcommand still runs the
    one-shot pipeline instead of failing argparse."""
    if argv is None:
        argv = sys.argv[1:]
    else:
        argv = list(argv)
    if not argv:
        return argv
    if argv[0] in ("-h", "--help", "-V", "--version"):
        return argv
    i = 0
    while i < len(argv) and argv[i].startswith("-"):
        if argv[i] == "--":
            return argv
        if argv[i].split("=", 1)[0] in _VALUE_OPTS and "=" not in argv[i]:
            i += 2
        else:
            i += 1
    if i < len(argv) and argv[i] not in _SUBCOMMANDS:
        return argv[:i] + ["oneshot"] + argv[i:]
    return argv


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(_pre_scan_argv(argv))
    term.init(getattr(args, "color", "auto"))
    _setup_logging(getattr(args, "verbose", False))
    if getattr(args, "config_file", None):
        os.environ["CROWDFLOW_CONFIG"] = args.config_file
    if getattr(args, "settings_file", None):
        os.environ["CROWDFLOW_SETTINGS"] = args.settings_file
    log.debug("crowdflow %s running: %s", __version__, " ".join(sys.argv[1:]))
    try:
        s = settings_mod.load_settings(os.environ.get("CROWDFLOW_SETTINGS"))
        if s.warnings and getattr(args, "command", None) != "init":
            for w in s.warnings:
                print(term.warn(w))
        if getattr(args, "runs_dir", None) is None:
            args.runs_dir = s.get("runs_dir", "runs") or "runs"
        return args.func(args)
    except LLMError as exc:
        log.error("error: %s", exc)
        print(term.err(str(exc)), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\ninterrupted", file=sys.stderr)
        return 130
    except Exception as exc:  # surface unexpected failures with a log trail
        log.exception("unexpected error")
        print(term.err(f"unexpected error: {exc}"), file=sys.stderr)
        print(term.info(f"details logged to {config.log_file()}"), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
