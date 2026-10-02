#!/usr/bin/env python3
"""A/B compare two scored Crowdflow runs.

    python3 compare.py runs/v1 runs/v2

Takes run directories (or report.json paths) already scored by aggregate.py.

The headline comparison is the OBJECTION DIFF - which objections the rewrite killed,
which survived it, and which new ones it introduced. That is a defensible read: it says
what changed in how people responded, without claiming to predict a campaign. The
conversion delta comes last with a noise verdict attached, because at n=10 one persona
changing their mind is a 10-point swing and calling that an improvement is how people
talk themselves into a worse pitch.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from aggregate import clip, content_tokens, similar, wrapped  # noqa: E402  (same-dir reuse)


def load_report(path: Path) -> dict:
    if path.is_dir():
        path = path / "report.json"
    if not path.exists():
        sys.exit(f"error: {path} not found - run aggregate.py on that run first")
    return json.loads(path.read_text())


def two_proportion_p(x1: int, n1: int, x2: int, n2: int) -> float:
    """Two-sided p-value for a difference in proportions (normal approximation)."""
    if n1 == 0 or n2 == 0:
        return 1.0
    p1, p2 = x1 / n1, x2 / n2
    pool = (x1 + x2) / (n1 + n2)
    se = math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2))
    if se == 0:
        return 1.0
    z = (p2 - p1) / se
    return round(2 * (1 - 0.5 * (1 + math.erf(abs(z) / math.sqrt(2)))), 4)


def arrow(delta: float, higher_is_better: bool = True) -> str:
    if abs(delta) < 1e-9:
        return "flat"
    good = delta > 0 if higher_is_better else delta < 0
    return ("up" if delta > 0 else "down") + (" (better)" if good else " (worse)")


def line(label: str, a: float, b: float, fmt: str = "{:+.3f}", higher_is_better: bool = True) -> str:
    delta = b - a
    return (f"  {label:<24} {fmt.format(a):>9} -> {fmt.format(b):>9}   "
            f"{fmt.format(delta):>9}  {arrow(delta, higher_is_better)}")


def pct(x: float) -> str:
    return f"{x * 100:.1f}%"


def main() -> None:
    ap = argparse.ArgumentParser(description="Compare two Crowdflow runs.")
    ap.add_argument("run_a", type=Path, help="the baseline run")
    ap.add_argument("run_b", type=Path, help="the variant run")
    args = ap.parse_args()

    a = load_report(args.run_a)
    b = load_report(args.run_b)

    na, nb = a["n"], b["n"]
    out: list[str] = []
    add = out.append

    add(f"A: {args.run_a}  (n={na}, {a['mode']})")
    add(f"B: {args.run_b}  (n={nb}, {b['mode']})")
    if a["mode"] != b["mode"]:
        add("! different channels - these runs are not comparable. Stop here.")
    pa = {p["persona"] for p in a.get("personas", [])}
    pb = {p["persona"] for p in b.get("personas", [])}
    if pa and pb and pa != pb:
        shared = len(pa & pb)
        add(f"! DIFFERENT AUDIENCES - only {shared} of {len(pa)} people appear in both "
            "runs.")
        add("  Whatever moved, you cannot attribute it to the copy: you changed the")
        add("  pitch AND the crowd. Copy personas.json from the first run into the")
        add("  second and rerun the reactions against the same people.")
        add("")
    if a.get("n_steps") != b.get("n_steps"):
        add(f"! step counts differ ({a.get('n_steps')} vs {b.get('n_steps')}) - "
            "the funnel comparison is only loosely meaningful.")
    add("")

    # ---- the defensible comparison: what changed in what people said ----
    oa = a.get("objections", [])
    ob = b.get("objections", [])
    for c in oa + ob:
        c["_tok"] = content_tokens(c["label"])

    killed, survived, introduced = [], [], []
    for ca in oa:
        match = next((cb for cb in ob if similar(ca["_tok"], cb["_tok"])), None)
        if match is None:
            killed.append(ca)
        else:
            survived.append((ca, match))
    for cb in ob:
        if not any(similar(ca["_tok"], cb["_tok"]) for ca in oa):
            introduced.append(cb)

    # A killed KILLER is worth more than a killed GRUMBLE, so lead with damage, not count.
    def tag(c: dict) -> str:
        return f"[{c.get('impact', '?'):<7}|{c.get('cause', '?'):<7}]"

    killers_gone = [c for c in killed if c.get("impact") == "KILLER"]
    killers_new = [c for c in introduced if c.get("impact") == "KILLER"]

    add("=" * 74)
    add("DID THE REWRITE CHANGE WHAT PEOPLE SAY? - the part you can defend")
    add("=" * 74)
    if killed:
        add(f"  GONE ({len(killed)}) - people said this in A and nobody said it in B:")
        for c in sorted(killed, key=lambda c: -c["persona_count"]):
            add(f"    -{c['persona_count']:>2}  {tag(c)} {clip(c['label'], 52)}")
    else:
        add("  GONE (0) - the rewrite did not eliminate a single objection.")
    if introduced:
        add(f"  NEW ({len(introduced)}) - nobody said this in A, and you caused it:")
        for c in sorted(introduced, key=lambda c: -c["persona_count"]):
            add(f"    +{c['persona_count']:>2}  {tag(c)} {clip(c['label'], 52)}")
    if survived:
        add(f"  STILL THERE ({len(survived)}) - raised in both, and how many people:")
        for ca, cb in sorted(survived, key=lambda p: -p[1]["persona_count"])[:6]:
            delta = cb["persona_count"] - ca["persona_count"]
            trend = "worse" if delta > 0 else ("better" if delta < 0 else "flat")
            add(f"    {ca['persona_count']:>2} -> {cb['persona_count']:<2} ({delta:+d}, {trend})  "
                f"{tag(cb)} {clip(ca['label'], 36)}")
    add("")
    if killers_gone or killers_new:
        add("  DEAL-KILLERS SPECIFICALLY - the ones that ended conversations:")
        for c in killers_gone:
            add(f"    killed off:  {clip(c['label'], 56)}")
        for c in killers_new:
            add(f"    introduced:  {clip(c['label'], 56)}")
        add("")

    sat_a, sat_b = a.get("saturation", {}), b.get("saturation", {})
    if sat_a.get("verdict") and sat_b.get("verdict"):
        add(f"  did each run hear everything? A: {sat_a['verdict']}, B: {sat_b['verdict']}")
        if "incomplete" in (sat_a["verdict"], sat_b["verdict"]):
            add("  ! at least one run had not heard it all - its objection map is incomplete,")
            add("    so part of this diff is just sample size, not the rewrite.")
        add("")

    add("HEADLINE")
    add(f"  {'metric':<24} {'A':>9}    {'B':>9}   {'delta':>9}")
    add(f"  {'expected close rate':<24} {pct(a['expected_conversion_rate']):>9} -> "
        f"{pct(b['expected_conversion_rate']):>9}   "
        f"{(b['expected_conversion_rate'] - a['expected_conversion_rate']) * 100:+8.1f}pt  "
        f"{arrow(b['expected_conversion_rate'] - a['expected_conversion_rate'])}")
    add(f"  {'said yes in-sim':<24} {a['conversions']:>9} -> {b['conversions']:>9}   "
        f"{b['conversions'] - a['conversions']:+9}  people")
    add(line("avg sentiment", a["avg_sentiment"], b["avg_sentiment"]))
    add(f"  {'heard full pitch':<24} {a['heard_full_pitch']:>9} -> {b['heard_full_pitch']:>9}   "
        f"{b['heard_full_pitch'] - a['heard_full_pitch']:+9}  people")
    add(f"  {'left':<24} {a['left']:>9} -> {b['left']:>9}   {b['left'] - a['left']:+9}  "
        f"{arrow(b['left'] - a['left'], higher_is_better=False)}")
    add(f"  {'blocked':<24} {a['blocked']:>9} -> {b['blocked']:>9}   "
        f"{b['blocked'] - a['blocked']:+9}  {arrow(b['blocked'] - a['blocked'], higher_is_better=False)}")
    add("")

    steps = min(len(a["listening_per_step"]), len(b["listening_per_step"]))
    if steps:
        add("ATTENTION BY STEP (listeners)")
        for i in range(steps):
            la, lb = a["listening_per_step"][i], b["listening_per_step"][i]
            sa = a["step_data"][i]["avg_score"]
            sb = b["step_data"][i]["avg_score"]
            add(f"  step {i + 1}   {la:>3} -> {lb:<3}  ({lb - la:+d})     "
                f"avg {sa:+.2f} -> {sb:+.2f}  ({sb - sa:+.2f})")
        add("")

    add("VERDICT")

    def say(text: str) -> None:
        for ln in wrapped(text, indent="  "):
            add(ln)

    if killed or introduced:
        say(f"Objection map: {len(killed)} gone, {len(introduced)} introduced. This is the "
            "finding - it describes what changed in people's stated reasons, which does not "
            "depend on the conversion math being right.")
    else:
        say("Objection map: unchanged. Whatever else moved, the rewrite did not change what "
            "people object to - that usually means it was cosmetic.")
    p = two_proportion_p(a["conversions"], na, b["conversions"], nb)
    delta_people = b["conversions"] - a["conversions"]
    exp_delta_pt = (b["expected_conversion_rate"] - a["expected_conversion_rate"]) * 100
    smallest_n = min(na, nb)
    one_persona_pt = 100 / smallest_n if smallest_n else 100

    people = "person" if abs(delta_people) == 1 else "people"
    if abs(delta_people) <= 1:
        say(f"Conversion headcount: NOISE. It moved {delta_people:+d} {people} "
            f"({one_persona_pt:.0f} points at n={smallest_n}). That is not a result.")
    elif p > 0.1:
        say(f"Conversion headcount: NOISE. p={p} on {delta_people:+d} conversions - at these "
            "sample sizes the swing is well inside what chance produces.")
    else:
        say(f"Conversion headcount: SIGNAL (weak). p={p} on {delta_people:+d} conversions. "
            "Real enough to keep, not enough to bet the campaign on. Rerun to confirm.")

    # Readiness-based expected rate is continuous, so it registers movement the binary
    # headcount can't see at small n. It is the better needle - just not proof on its own.
    if abs(exp_delta_pt) < one_persona_pt / 2:
        say(f"Expected close rate: moved {exp_delta_pt:+.1f}pt, under half of what one person "
            "is worth here. Treat as unchanged.")
    else:
        direction = "warmer" if exp_delta_pt > 0 else "colder"
        say(f"Expected close rate: moved {exp_delta_pt:+.1f}pt (one person = "
            f"{one_persona_pt:.0f}pt). The crowd got {direction} even where the headcount "
            "didn't flip - readiness is the finer needle at this sample size, so this is the "
            "more trustworthy of the two, but still confirm with a rerun.")

    if smallest_n < 10:
        say(f"! n={smallest_n}. Below 10 personas nothing here is a rate, it is a handful of "
            "opinions. Regenerate a bigger audience before drawing conclusions.")

    say("Reminder: if more than one thing changed between A and B, whatever moved, you "
        "don't know why.")

    print("\n".join(out))


if __name__ == "__main__":
    main()
