"""python3 -m mission_router.lexicon {build,evaluate,gold,gold-sim,template,explain,observe,learn-check} (run from ``src``)."""
import argparse
import json
import os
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
    observe = commands.add_parser("observe", help="record a finished mission in the learning ledger")
    observe.add_argument("mission", type=Path, help="a TraceGrid mission as JSON")
    observe.add_argument("--served", required=True, help="comma-separated capabilities that served the mission")
    observe.add_argument("--subject", default="unknown", help="the owner's account; stored only as a one-way hash")
    observe.add_argument("--source", choices=("mission-run", "agent-execution"), default="mission-run")
    observe.add_argument("--unvalidated", action="store_true", help="validation did not accept the run; agent words from it are ignored")
    observe.add_argument("--context", default=os.environ.get("CONTEXT", ""),
                         help="the deploy context the mission ran in (Netlify's CONTEXT); only production missions are recorded")
    simulated = commands.add_parser("gold-sim", help="score the frozen simulated gold set (proof-of-concept calibration)")
    simulated.add_argument("--write", type=int, metavar="MISSIONS", help="generate and freeze a new simulated gold set of this size first")
    gate = commands.add_parser("learn-check", help="shadow-test learned terms; a passing set becomes the last validated standard, "
                                                    "otherwise the last one stays in force and this exits 1")
    gate.add_argument("--runs", type=int, default=1000)
    gate.add_argument("--no-write", action="store_true", help="check only; do not record a passing set as the last validated standard")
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
    elif args.command == "observe":
        from .formula import Intake, Router
        from .learning import observe as record
        mission = json.loads(args.mission.read_text())
        intake, router = Intake.from_mission(mission), Router.load()
        text = " . ".join([intake.wording(), *(value for _, value in intake.cues)])
        inferred = router.decide(intake).inferred
        # The mission's own names and places, as the owner entered them and as the facet reader found them, compared the
        # way the learner keys words (singular).
        values = [target["value"] for target in inferred["searchTargets"]] + [value for _, value in intake.targets]
        excluded = frozenset(form for value in values for word in build.tokenize(value) for form in (word, build.singular(word)))
        try:
            result = record(str(mission.get("id") or args.mission.stem), args.subject, text, args.served.split(","), router.vocabulary | router.known,
                            source=args.source, excluded=excluded, validated=not args.unvalidated, context=args.context).__dict__
        except ValueError as error:
            print(str(error), file=sys.stderr)
            return 1
    elif args.command == "gold-sim":
        from . import calibrate
        if args.write:
            calibrate.write_gold(args.write)
        result = calibrate.evaluate()
        print(json.dumps(result, indent=1))
        return 0 if result["met"] else 1
    elif args.command == "learn-check":
        result = evaluate.learning_gate(args.runs, write=not args.no_write)
        print(json.dumps(result, indent=1))
        return 0 if result["passed"] else 1
    else:
        result = evaluate.explain(json.loads(args.mission.read_text()))
    print(json.dumps(result, indent=1))
    return 0


sys.exit(main())
