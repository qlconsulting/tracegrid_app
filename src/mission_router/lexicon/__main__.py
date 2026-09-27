"""python3 -m mission_router.lexicon {build,evaluate,gold,template,explain} (run from ``src``)."""
import argparse
import json
import sys
from pathlib import Path

from . import build, evaluate


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m mission_router.lexicon", description="Build and evaluate the routing lexicon.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("build", help="rebuild the lexicon, tool profiles, review sheet and report")
    synthetic = commands.add_parser("evaluate", help="run the synthetic formula evaluation and property checks")
    synthetic.add_argument("--runs", type=int, default=5000, help="synthetic intakes per condition")
    synthetic.add_argument("--seed", type=int, default=11)
    synthetic.add_argument("--no-write", action="store_true", help="print results without writing them")
    gold = commands.add_parser("gold", help="score the formula on the gold set of past missions")
    gold.add_argument("path", nargs="?", type=Path, default=build.GOLD_PATH)
    template = commands.add_parser("template", help="start a gold set from exported missions, answers left blank")
    template.add_argument("missions", type=Path, help="JSON array, {\"missions\": [...]}, or JSONL of TraceGrid missions")
    template.add_argument("out", nargs="?", type=Path, default=build.GOLD_PATH)
    explain = commands.add_parser("explain", help="show the formula's decision for one mission")
    explain.add_argument("mission", type=Path, help="a TraceGrid mission as JSON")
    args = parser.parse_args(argv)

    if args.command == "build":
        result = build.run()
    elif args.command == "evaluate":
        result = evaluate.run_synthetic(args.runs, args.seed, write=not args.no_write)
    elif args.command == "gold":
        if not args.path.exists():
            print(f"No gold set at {args.path}. Start one with: python3 -m mission_router.lexicon template missions.json", file=sys.stderr)
            return 1
        result = evaluate.evaluate_gold(args.path)
    elif args.command == "template":
        result = {"written": evaluate.write_template(args.missions, args.out), "path": str(args.out)}
    else:
        result = evaluate.explain(json.loads(args.mission.read_text()))
    print(json.dumps(result, indent=1))
    return 0


sys.exit(main())
