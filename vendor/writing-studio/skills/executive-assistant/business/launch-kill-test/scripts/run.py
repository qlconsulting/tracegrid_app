from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.aggregate import aggregate_run
from scripts.compare import compare_runs
from scripts.learn import record_outcome
from scripts.threads import write_report
from scripts.validate import validate_run_directory


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    handler = getattr(args, "handler", None)
    if handler is None:
        parser.print_help()
        return 1
    return handler(args)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Launch Kill Test CLI. Run directories must contain brief.json, personas.json, and reactions.jsonl."
        )
    )
    subparsers = parser.add_subparsers(dest="command")

    validate_parser = subparsers.add_parser(
        "validate",
        help="Validate a run directory containing brief.json, personas.json, and reactions.jsonl.",
    )
    validate_parser.add_argument("run_dir", help="Path to the run directory to validate.")
    validate_parser.set_defaults(handler=_handle_validate)

    aggregate_parser = subparsers.add_parser(
        "aggregate",
        help="Aggregate a validated run directory into report.json and print the report.",
    )
    aggregate_parser.add_argument("run_dir", help="Path to the run directory to aggregate.")
    aggregate_parser.set_defaults(handler=_handle_aggregate)

    compare_parser = subparsers.add_parser(
        "compare",
        help="Compare two run directories and write comparison.json into the after directory.",
    )
    compare_parser.add_argument("before_dir", help="Path to the baseline run directory.")
    compare_parser.add_argument("after_dir", help="Path to the revised run directory.")
    compare_parser.set_defaults(handler=_handle_compare)

    learn_parser = subparsers.add_parser(
        "learn",
        help="Record post-launch learning facts into a profile JSON file.",
    )
    learn_subparsers = learn_parser.add_subparsers(dest="learn_command")

    learn_outcome_parser = learn_subparsers.add_parser(
        "outcome",
        help="Append an outcome record from an outcome JSON file.",
    )
    learn_outcome_parser.add_argument("profile_path", help="Path to the profile.json file to update.")
    learn_outcome_parser.add_argument("outcome_path", help="Path to the JSON file describing the outcome.")
    learn_outcome_parser.set_defaults(handler=_handle_learn_outcome)

    report_parser = subparsers.add_parser(
        "report",
        help="Write threads.html for a run directory, generating report.json first if needed.",
    )
    report_parser.add_argument("run_dir", help="Path to the run directory to render.")
    report_parser.set_defaults(handler=_handle_report)

    return parser


def _handle_validate(args: argparse.Namespace) -> int:
    run_dir = Path(args.run_dir)
    errors = validate_run_directory(run_dir)
    if errors:
        print(json.dumps({"ok": False, "errors": errors}, indent=2))
        return 1
    print(json.dumps({"ok": True, "run_dir": str(run_dir)}, indent=2))
    return 0


def _handle_aggregate(args: argparse.Namespace) -> int:
    report = aggregate_run(Path(args.run_dir))
    print(json.dumps(report, indent=2))
    return 0


def _handle_compare(args: argparse.Namespace) -> int:
    comparison = compare_runs(Path(args.before_dir), Path(args.after_dir))
    print(json.dumps(comparison, indent=2))
    return 0


def _handle_learn_outcome(args: argparse.Namespace) -> int:
    outcome = _load_json(Path(args.outcome_path))
    profile = record_outcome(Path(args.profile_path), outcome)
    print(json.dumps(profile, indent=2))
    return 0


def _handle_report(args: argparse.Namespace) -> int:
    run_dir = Path(args.run_dir)
    report_path = run_dir / "report.json"
    if not report_path.exists():
        report = aggregate_run(run_dir)
    else:
        report = _load_json(report_path)
    output_path = write_report(run_dir)
    print(
        json.dumps(
            {
                "ok": True,
                "verdict": report.get("verdict", ""),
                "report_path": str(output_path),
            },
            indent=2,
        )
    )
    return 0


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    raise SystemExit(main())
