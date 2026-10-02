#!/usr/bin/env python3
"""Score a Crowdflow run. The deliverable is the objection map; the rates are support.

Reads a run directory containing brief.json and reactions.jsonl (personas.json optional),
writes report.json next to them, and prints a readable dashboard.

    python3 aggregate.py runs/my-run
    python3 aggregate.py runs/my-run --json      # machine output only
    python3 aggregate.py runs/my-run --numbers   # force the rates section on a recon run

Stdlib only. All judgment belongs to the model; all arithmetic belongs here.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import textwrap
from pathlib import Path
from typing import Any, Iterable

# --- calibration curve (see references/judging.md) ---------------------------------

DEFAULT_CEILING = 0.8
DEFAULT_MIDPOINT = 7.5
DEFAULT_STEEPNESS = 0.7

GONE = {"left", "blocked"}
LISTENING = {"engaged", "skimming"}
TERMINAL = GONE

WIDTH = 78


def readiness_to_probability(
    readiness: float,
    engagement: str = "engaged",
    ceiling: float = DEFAULT_CEILING,
    midpoint: float = DEFAULT_MIDPOINT,
    steepness: float = DEFAULT_STEEPNESS,
) -> float:
    """Map a final purchase_readiness (0-10) to a real-world close probability.

    Zero for anyone who left or blocked: no close is possible regardless of the last
    readiness they happened to report.
    """
    if str(engagement).strip().lower() in GONE:
        return 0.0
    x = max(0.0, min(10.0, float(readiness)))
    z = max(-60.0, min(60.0, steepness * (x - midpoint)))
    return round(ceiling / (1.0 + math.exp(-z)), 4)


# --- text clustering ---------------------------------------------------------------
# The objection map is the product, so near-duplicates have to collapse. "too expensive"
# and "the price is way too high" are one objection; exact-string counting would report
# them as two and quietly destroy the headline number.

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "if", "is", "are", "was", "were", "be", "been",
    "to", "of", "in", "on", "at", "for", "with", "about", "this", "that", "these", "those",
    "it", "its", "i", "im", "id", "ive", "my", "me", "you", "your", "youre", "they", "them",
    "their", "we", "our", "he", "she", "his", "her", "do", "does", "did", "dont", "doesnt",
    "not", "no", "so", "just", "really", "very", "too", "would", "could", "should", "can",
    "cant", "will", "wont", "have", "has", "had", "get", "got", "one", "what", "why", "how",
    "who", "when", "where", "whether", "some", "any", "much", "even", "still", "yet", "now",
    "thing", "things", "something", "anything", "sounds", "seems", "feel", "feels", "like",
}


def content_tokens(text: str) -> set[str]:
    """Meaning-bearing tokens, crudely singularized."""
    words = re.findall(r"[a-z0-9$]+", str(text).lower())
    out = set()
    for w in words:
        if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
            w = w[:-1]
        if len(w) >= 2 and w not in STOPWORDS:
            out.add(w)
    return out


def similar(a: set[str], b: set[str]) -> bool:
    """Do two objections say the same thing?

    Uses the overlap coefficient (shared / smaller set) rather than Jaccard, because the
    two sides are routinely very different lengths: a user's terse anticipated objection
    ("too expensive, the guy down the street does it for $120") against a persona's
    specific one ("$185 is more than the guy down the street who charges 120"). Jaccard
    scores that pair at 0.36 and splits them, which silently reports an anticipated
    objection as a new discovery - the single worst error this script can make.
    """
    if not a or not b:
        return False
    overlap = len(a & b)
    if overlap == 0:
        return False
    smaller = min(len(a), len(b))
    # A one-token objection may only absorb another short one, or "price" swallows
    # every sentence that happens to mention price.
    if smaller == 1:
        return max(len(a), len(b)) <= 3
    if overlap >= 2 and overlap / smaller >= 0.5:
        return True
    return overlap / len(a | b) >= 0.5


def cluster(items: Iterable[tuple]) -> list[dict[str, Any]]:
    """Group (persona, text[, meta]) tuples into themes.

    Counts DISTINCT PERSONAS, not mentions - one person repeating "who is this?" at
    every step is one objection, not four, and conflating them is how a map ends up
    dominated by whoever talked the most.

    The optional third element is a dict carried through to `evidence`, so the report can
    show when an objection first landed and what the person actually said at the time.
    """
    clusters: list[dict[str, Any]] = []
    for item in items:
        persona, text = item[0], item[1]
        meta = dict(item[2]) if len(item) > 2 and isinstance(item[2], dict) else {}
        meta["persona"] = persona
        text = str(text).strip()
        if not text:
            continue
        tokens = content_tokens(text)
        if not tokens:
            continue
        meta["text"] = text
        theme = meta.get("theme") or ""
        for c in clusters:
            # An explicit theme is authoritative: same theme means same objection, and a
            # different theme blocks a token-similarity merge the model already rejected.
            if theme or c.get("theme"):
                if theme != c.get("theme"):
                    continue
                c["tokens"] |= tokens
                c["personas"].add(persona)
                c["mentions"] += 1
                c["forms"][text] = c["forms"].get(text, 0) + 1
                c["evidence"].append(meta)
                break
            if similar(tokens, c["tokens"]):
                c["tokens"] |= tokens
                c["personas"].add(persona)
                c["mentions"] += 1
                c["forms"][text] = c["forms"].get(text, 0) + 1
                c["evidence"].append(meta)
                break
        else:
            clusters.append({
                "tokens": tokens,
                "theme": theme,
                "personas": {persona},
                "mentions": 1,
                "forms": {text: 1},
                "evidence": [meta],
                "first_persona": persona,
            })
    out = []
    for c in clusters:
        # Label with the commonest surface form, tie-broken toward the shortest: the label
        # is for scanning. The specific long forms show up underneath as evidence.
        label = sorted(c["forms"].items(), key=lambda kv: (-kv[1], len(kv[0])))[0][0]
        examples = sorted(c["forms"], key=len, reverse=True)[:3]
        steps = [m["step"] for m in c["evidence"] if isinstance(m.get("step"), int)]
        out.append({
            "label": c.get("theme") or label,
            "verbatim": label,
            "theme": c.get("theme", ""),
            "examples": examples,
            "personas": sorted(c["personas"]),
            "persona_count": len(c["personas"]),
            "mentions": c["mentions"],
            "first_persona": c["first_persona"],
            "first_step": min(steps) if steps else None,
            "evidence": c["evidence"],
            "_tokens": c["tokens"],
        })
    return sorted(out, key=lambda c: (-c["persona_count"], -c["mentions"]))


# --- buyer fit ---------------------------------------------------------------------

INCOME_SPEND = {
    "<$40k": 0.15,
    "$40k-$80k": 0.4,
    "$80k-$120k": 0.6,
    "$120k-$200k": 0.8,
    "$200k+": 1.0,
}

DECISION_EASE = {
    "spontaneous": 0.9,
    "social-proof-driven": 0.65,
    "value-driven": 0.55,
    "analytical": 0.45,
    "risk-averse": 0.2,
}

TEMPERAMENT_WARMTH = {
    "enthusiastic-excitable": 0.9,
    "upbeat-optimistic": 0.85,
    "charismatic-persuasive": 0.7,
    "laid-back-easygoing": 0.65,
    "stoic-reserved": 0.45,
    "anxious-cautious": 0.35,
    "aggressive-demanding": 0.3,
    "cynical-skeptical": 0.25,
    "grumpy-curmudgeon": 0.2,
    "angry-resentful": 0.1,
}

# (id, min fit score, label) ordered best to worst.
SEGMENTS = [
    ("seg_hot", 0.62, "Hot Prospects"),
    ("seg_warm", 0.48, "Warm Leads"),
    ("seg_tough", 0.34, "Tough Sells"),
    ("seg_cold", 0.0, "Long Shots"),
]


def buyer_fit_score(persona: dict[str, Any]) -> float:
    """0-1 estimate of how good a client this persona is likely to be.

    Weighted blend of concrete buying signals; missing signals drop out and the
    remaining weights renormalize.
    """
    parts: list[tuple[float, float]] = []
    ease = DECISION_EASE.get(str(persona.get("decision_making", "")).strip().lower())
    if ease is not None:
        parts.append((0.25, ease))
    warmth = TEMPERAMENT_WARMTH.get(str(persona.get("temperament", "")).strip().lower())
    if warmth is not None:
        parts.append((0.2, warmth))
    spend = INCOME_SPEND.get(str(persona.get("income_bracket", "")).strip())
    if spend is not None:
        parts.append((0.2, spend))
    attention = persona.get("attention_span")
    if isinstance(attention, (int, float)):
        parts.append((0.15, max(0.0, min(1.0, float(attention)))))
    aw = persona.get("presenter_awareness")
    if isinstance(aw, dict) and isinstance(aw.get("trust"), (int, float)):
        parts.append((0.2, max(0.0, min(1.0, float(aw["trust"])))))
    if not parts:
        return 0.5
    return round(sum(w * v for w, v in parts) / sum(w for w, _ in parts), 3)


def segment_of(fit: float) -> tuple[str, str]:
    for seg_id, threshold, label in SEGMENTS:
        if fit >= threshold:
            return seg_id, label
    return SEGMENTS[-1][0], SEGMENTS[-1][2]


# --- objection root causes ---------------------------------------------------------
# The pattern match is a keyword heuristic only. The model must verify it against the
# real objection text; see references/diagnosis.md. Order matters: first match wins.

CAUSES = ["TRUST", "VALUE", "PRICE", "FIT", "INERTIA", "CHANNEL"]

# Order matters: first match wins, so the least ambiguous signals go first. These were
# widened after a B2B run left 23 of 32 objections unclassified - the original set was
# tuned on consumer language (ladders, roofers, gutters) and fell apart on "not on my
# scorecard" and "you put re: on an email I never replied to".
CAUSE_PATTERNS = [
    ("PRICE", r"pric|expensiv|cost|afford|budget|cheap|\$|too much money|charge|steep|"
              r"pricey|worth (it|\$|\d|the (money|price|cost))|\d+\s*(bucks|dollars)|"
              r"more than (i|we|the last)|out of (my|our) range|can'?t justify"),

    # CHANNEL is about the message failing AS A MESSAGE - subject line, from-name, the
    # fake reply thread, the cadence. Distinct from TRUST because the cure is mechanical
    # rather than evidentiary: no amount of proof survives being read as spam.
    ("CHANNEL", r"subject line|from.?name|unsolicited|did(n'?t| not) ask|never asked|"
                r"cold (email|call|dm|outreach|pitch)|take me off|unsubscrib|\bspam\b|"
                r"junk mail|mail.?merge|\btemplate\b|blast|\bre:|fake (reply|thread)|"
                r"pretending we|wrote again|emailed (me )?(twice|again)|second email|"
                r"third email|another (seo|sales|vendor|agency) (email|pitch|guy|person)|"
                r"(fourth|third|fifth) .{0,30}(this|last) week|how did you get (my|this)|"
                r"where did you get (my|this)|scraped|"
                r"(assistant|ea|gatekeeper) (filters|screens|clears)|filters out|"
                r"filtered out|never (opened|answered) (it|the first)|deleted it|"
                r"last one from me"),

    ("FIT", r"not for me|don'?t need|do not need|irrelevant|not my |"
            r"wrong (person|function|department|team|contact|number|house|address|area|"
            r"neighborhood)|doesn'?t apply|not relevant|not our|landlord|i rent|renting|"
            r"not the owner|don'?t own|across the river|outside your|not in your|hoa|"
            r"not on my (scorecard|list|remit|radar)|belongs to (our|the|my)|"
            r"our (dev|developer|it|engineer|agency) (owns|handles)|pitching the wrong|"
            r"make .{0,24}my problem|different (city|state|area)|moved away"),

    ("INERTIA", r"already (have|use|using|got|pay|works|fine|handles|handled)|later|maybe next|"
                r"no time|too busy|think about it|send me|circle back|another time|not now|"
                r"do it myself|handle it myself|my own ladder|diy|"
                r"until (spring|summer|fall|winter|december|january|q1|next|the|after)|"
                r"wait (until|till|for|and see)|next (month|year|season|spring|quarter)|"
                r"busy season|remodel|right now|this month|no bandwidth|underwater|buried|"
                r"packing (my|every) order|replatform|migration|"
                r"procurement|security review|legal review|vendor onboarding|"
                r"ask my (husband|wife|partner|boss|spouse)|run (it|this|that) (past|by)|"
                r"check with|sign off|approv|the board|not my (call|signature)|"
                r"my (director|boss|cmo|cfo|coo)|stick(ing)? with|my guy|our guy|"
                r"brother.?in.?law|family|loyal|unpick|relationship|switch|fire (my|our)|"
                r"asked for a call|too big an ask|(fifteen|15) minute|book a call|"
                r"do(n'?t| not) want a .{0,14}call|before .{0,24}earned it|"
                r"six weeks of attention"),

    ("TRUST", r"who (are|is) (you|this)|scam|trust|proof|legit|never heard|sketch|"
              r"credential|evidence|too good to be true|fake|prove it|verif|real business|"
              r"insur|licen[sc]|bonded|reference|(google|yelp|customer|online|star) review|"
              r"guy with a truck|fly.?by.?night|deposit|never came back|ripped off|"
              r"burn(ed|t) (me|us|before)|took (my|our) money|creepy|been watching|stalk|"
              r"you assumed|did(n'?t| not) look at|never looked at|"
              r"(opened|looked at) (my|our) site|\bnda\b|can'?t (check|verify)|"
              r"check you out|vouch|who (else )?have you|"
              r"have you (ever |actually )?(done|worked|built|fixed)|"
              r"which (brands|clients|companies|customers) have you|"
              r"a description of a problem|not evidence|is not a number|slide deck|"
              r"pressure|pushy|hard sell|guarantee"),

    ("VALUE", r"why (do|would) (i|they|we)|what'?s the point|not seeing|unclear|vague|"
              r"so what|what does it (even )?do|benefit|buzzword|why bother|"
              r"don'?t see (the|any|why)|need doing|seems like a lot|not convinced|"
              r"show me (the|what|any)|nothing showing|isn'?t a problem|seem fine|"
              r"fine as (is|they are)|never had a problem|"
              r"do(n'?t| not) know what|no idea what|jargon|written like i already|"
              r"assumes i|over my head|too technical|"
              r"do(n'?t| not) know whether|can'?t tell (if|whether)|describing us or|"
              r"assumed .{0,24}(fine|handled)|we come up|we rank|already rank|"
              r"number one for|first result|why ha(s|sn'?t) (nobody|no one|my|our|anyone)"),
]

# What each cause actually means, and the move that fixes it. Printed inline so the
# dashboard explains itself without a second document open.
CAUSE_MEANING = {
    "TRUST": ("they don't believe you, or don't know who you are",
              "add proof they can check, from YOUR real material. Shrink the ask. "
              "More enthusiasm makes this worse"),
    "VALUE": ("they can't tell why it matters, or whether it's even about them",
              "open with their problem in their words, and cut the jargon that assumes "
              "they already agree"),
    "PRICE": ("the number landed before the value did",
              "put the price next to what the problem costs them, offer a smaller first "
              "step, or accept this segment can't pay it"),
    "FIT": ("you are talking to the wrong person, or the wrong function",
            "a targeting fix, not a copy fix. No rewrite saves a bad list - and when they "
            "name the right person, take the handoff instead of arguing"),
    "INERTIA": ("they cope already, or cannot act right now, or cannot act alone",
                "make the ask smaller and match it to when they can actually move"),
    "CHANNEL": ("the message is failing as a message, before the offer gets read",
                "mechanical fix: subject line, from-name, the fake 're:', the cadence. "
                "No offer survives being read as spam"),
    "OTHER": ("did not match any standard cause - read these yourself",
              "judge each one by hand, the keyword hint gave up"),
}

CAUSE_BLIND_SPOT = {
    "TRUST": "nobody questioned who you are - either your credibility is doing its job, or the "
             "audience skews warmer than your real list",
    "VALUE": "nobody asked why they should care - unusual for cold traffic, check the audience "
             "isn't pre-sold on the problem",
    "PRICE": "nobody pushed back on cost - if your pitch names a price, that's suspicious; if it "
             "doesn't, you haven't tested the hardest objection yet",
    "FIT": "nobody said 'wrong person' - either targeting is right, or the audience is too "
           "homogeneous to reveal a fit problem",
    "INERTIA": "nobody deferred or mentioned an incumbent - rare in the real world, where "
               "'we already have someone' is the most common answer of all",
    "CHANNEL": "nobody objected to being contacted this way at all - unusual for cold outreach, "
               "so check the audience isn't unrealistically patient with strangers",
}

# How much damage an objection did, judged by what happened to the people who raised it.
IMPACT_MEANING = {
    "KILLER": "the people who said this mostly died on the spot",
    "DRAG": "it cost them warmth without ending the conversation",
    "GRUMBLE": "they said it and stayed interested anyway",
}


VALID_CAUSES = set(CAUSES)


def classify_objection(text: str) -> str:
    """Keyword fallback for objections the model did not tag."""
    low = str(text).lower()
    for cause, pattern in CAUSE_PATTERNS:
        if re.search(pattern, low):
            return cause
    return "OTHER"


def unpack_objection(raw: Any) -> tuple[str, str, str]:
    """Accept a plain string or {"text", "cause", "theme"}.

    Returns (text, model_cause_or_blank, theme_or_blank). The model tags both where it
    has the context to get them right; the regex only covers what comes back untagged.
    A cause outside the known set is dropped rather than trusted, so a typo cannot
    invent a seventh one.

    `theme` is the short label for the underlying objection, shared across personas who
    raised the same thing in different words. Token clustering cannot see that "no studio
    name anywhere" and "just a first name and Sent from my iPhone" are one objection, and
    a map that splits them reports two findings where there is one.
    """
    if isinstance(raw, dict):
        text = str(raw.get("text") or raw.get("objection") or raw.get("label") or "")
        cause = str(raw.get("cause") or "").strip().upper()
        theme = str(raw.get("theme") or "").strip().lower()
        return text, (cause if cause in VALID_CAUSES else ""), theme
    return str(raw), "", ""


def resolve_cause(entry: dict) -> str:
    """A cluster's cause: what the model called it, else the keyword guess."""
    tagged = [m.get("cause") for m in entry.get("evidence", []) if m.get("cause")]
    if tagged:
        return max(set(tagged), key=tagged.count)
    return classify_objection(entry["label"])


# "nothing would convince me" is a real answer but a useless suggestion, and it outranks
# every actionable one if left in the pile. Counted separately instead.
NOTHING_RE = re.compile(r"^\W*(nothing|none|n/?a|no idea|not a thing|honestly nothing)\b", re.I)


def classify_objection(text: str) -> str:
    low = str(text).lower()
    for cause, pattern in CAUSE_PATTERNS:
        if re.search(pattern, low):
            return cause
    return "OTHER"


# --- loading -----------------------------------------------------------------------



# --- the channel ---------------------------------------------------------------------
# `mode` selects the script family and nothing else: "email" means triage happens before
# reading and silence is the norm, "dm" means a message inside a thread. Everything the
# user reads comes from the channel spec, because "unsubscribed", "hung up" and "left it
# in message requests" are different events and flattening them hides what happened.
# See references/channels.md.

DEFAULT_STATES = {
    "email": {"engaged": "read it all", "skimming": "skimmed",
              "tuned_out": "never opened", "left": "unsubscribed",
              "blocked": "marked spam"},
    "dm": {"engaged": "heard it all", "skimming": "half-listening",
           "tuned_out": "tuned out", "left": "walked away", "blocked": "blocked you"},
}


# Real-world base rates, as fractions of the audience. A run that lands well above these
# is not a good pitch, it is a run that talked itself into one - and every objection it
# surfaces is softer than reality. Channels can override with expected_open /
# expected_reply. See references/simulation.md.
BASE_RATES = {
    "email": {"open": (0.20, 0.50), "reply": (0.0, 0.15)},
    "dm": {"open": (0.45, 0.90), "reply": (0.02, 0.25)},
}


def observed_rates(run_dir: Path, channel: dict) -> dict[str, Any]:
    """What this user's real sends on this channel actually did, if they told us.

    Beats the industry default every time: their list, their domain and their offer are
    the only sample that matters, and once there is one real send it is a better prior
    than anything hardcoded here.
    """
    prof_path = run_dir.parent / "profile.json"
    if not prof_path.exists():
        return {}
    try:
        prof = json.loads(prof_path.read_text())
    except (json.JSONDecodeError, OSError):
        return {}
    return (prof.get("calibration") or {}).get(channel.get("name", ""), {})


def realism_check(channel: dict, n: int, opened: int, replied: int,
                  observed: dict[str, Any] | None = None) -> dict[str, Any]:
    """Compare what the run produced against what the channel really does."""
    mode = channel.get("mode", "dm")
    base = BASE_RATES.get(mode, BASE_RATES["dm"])
    lo_o, hi_o = channel.get("expected_open") or base["open"]
    lo_r, hi_r = channel.get("expected_reply") or base["reply"]

    # A real send from this user outranks the industry band. Allow a little headroom
    # above what they have actually seen, because a better pitch should beat their
    # current one - but not by a multiple.
    source = "industry averages"
    obs = observed or {}
    if obs.get("n_sends"):
        if obs.get("open_rate") is not None:
            hi_o = min(1.0, obs["open_rate"] * 1.5)
            lo_o = obs["open_rate"] * 0.5
        if obs.get("reply_rate") is not None:
            hi_r = min(1.0, max(obs["reply_rate"] * 2.0, obs["reply_rate"] + 0.03))
            lo_r = 0.0
        source = (f"your own {obs['n_sends']} real send"
                  f"{'' if obs['n_sends'] == 1 else 's'}")
    if not n:
        return {}
    o_rate, r_rate = opened / n, replied / n
    flags = []
    if o_rate > hi_o:
        flags.append(f"{opened} of {n} engaged with it ({o_rate * 100:.0f}%), against "
                     f"{lo_o * 100:.0f}-{hi_o * 100:.0f}% from {source}")
    if r_rate > hi_r:
        flags.append(f"{replied} of {n} replied ({r_rate * 100:.0f}%), against "
                     f"{lo_r * 100:.0f}-{hi_r * 100:.0f}% from {source}")
    if o_rate < lo_o and opened == 0:
        flags.append("nobody engaged at all, so there is no reaction data to read")
    return {
        "opened": opened, "replied": replied, "n": n,
        "open_rate": round(o_rate, 3), "reply_rate": round(r_rate, 3),
        "expected_open": [round(lo_o, 3), round(hi_o, 3)],
        "expected_reply": [round(lo_r, 3), round(hi_r, 3)],
        "baseline": source, "optimistic": bool(flags), "flags": flags,
    }


def resolve_channel(brief: dict) -> dict:
    """Fill in whatever the brief left out, so rendering never has to branch on mode."""
    ch = dict(brief.get("channel") or {})
    mode = str(ch.get("mode") or brief.get("mode") or "dm").lower()
    if mode not in DEFAULT_STATES:
        mode = "dm"
    ch["mode"] = mode
    ch.setdefault("name", "cold email" if mode == "email" else "cold DM")
    states = dict(DEFAULT_STATES[mode])
    states.update({k: v for k, v in (ch.get("states") or {}).items() if v})
    ch["states"] = states
    ch.setdefault("opened_verb", "opened" if mode == "email" else "engaged")
    return ch


def normalize_brief(brief: dict) -> dict:
    """Fill in everything the brief left out.

    Only two fields are actually required of the user - the pitch and the audience - so
    the rest is inferred here rather than demanded up front. Old field names still work.
    """
    b = dict(brief)

    pitch = b.get("pitch") or b.get("pitch_steps") or []
    if isinstance(pitch, str):
        pitch = [pitch]
    b["pitch_steps"] = [str(s) for s in pitch]

    b["audience"] = b.get("audience") or b.get("audience_description") or ""

    if not b.get("mode") and (b.get("channel") or {}).get("mode"):
        b["mode"] = b["channel"]["mode"]
    if not b.get("mode"):
        first = (b["pitch_steps"][0] if b["pitch_steps"] else "").strip()
        low = first.lower()
        email_tells = (
            low.startswith("subject:")
            or bool(b.get("sender_identity"))
            or "sent from my" in low
            or re.search(r"unsubscribe|re:\s|@[\w.-]+\.\w{2,}", low) is not None
            or len(first) > 400          # nobody sends a 400-character DM
        )
        b["mode"] = "email" if email_tells else "dm"

    # The NEW-vs-anticipated split needs a baseline. Two of them, scored differently:
    #
    #   known_objections     - the user's own guesses. Usually three vague lines, so they
    #                          get credit for a shared ROOT CAUSE: if they expected price
    #                          pushback and got price pushback, they expected it.
    #   predicted_objections - the model's, written before the run. These get credit only
    #                          on a TEXTUAL match. A model asked for 5-8 predictions will
    #                          name all five root causes, and cause-level credit there
    #                          would mark every finding as anticipated and quietly delete
    #                          the entire point of the run.
    b["_known_user"] = [k for k in (b.get("known_objections") or []) if str(k).strip()]
    b["_known_predicted"] = [k for k in (b.get("predicted_objections") or []) if str(k).strip()]
    b["_known"] = b["_known_user"] + b["_known_predicted"]
    if b["_known_user"] and b["_known_predicted"]:
        b["_known_source"] = "your list plus the pre-run prediction"
    elif b["_known_user"]:
        b["_known_source"] = "your list"
    elif b["_known_predicted"]:
        b["_known_source"] = "the pre-run prediction"
    else:
        b["_known_source"] = ""

    b["recon"] = bool(b.get("recon", True))
    b["channel"] = resolve_channel(b)
    b["mode"] = b["channel"]["mode"]
    return b


def load_run(run_dir: Path) -> tuple[dict, list[dict], list[dict]]:
    brief_path = run_dir / "brief.json"
    personas_path = run_dir / "personas.json"
    reactions_path = run_dir / "reactions.jsonl"

    missing = [p.name for p in (brief_path, reactions_path) if not p.exists()]
    if missing:
        sys.exit(f"error: {run_dir} is missing {', '.join(missing)}")

    brief = normalize_brief(json.loads(brief_path.read_text()))

    personas: list[dict] = []
    if personas_path.exists():
        raw = json.loads(personas_path.read_text())
        personas = raw.get("personas", raw) if isinstance(raw, dict) else raw

    reactions = []
    for lineno, line in enumerate(reactions_path.read_text().splitlines(), 1):
        line = line.strip()
        if not line:
            continue
        try:
            reactions.append(json.loads(line))
        except json.JSONDecodeError as exc:
            sys.exit(f"error: reactions.jsonl line {lineno} is not valid JSON: {exc}")

    if not reactions:
        sys.exit("error: reactions.jsonl is empty - nothing to score")
    return brief, personas, reactions


def persona_name(row: dict) -> str:
    for key in ("persona", "name", "persona_name"):
        val = row.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
        if isinstance(val, dict) and val.get("name"):
            return str(val["name"])
    return "?"


# --- per-persona rollup ------------------------------------------------------------


def score_persona(row: dict, curve: dict[str, float]) -> dict[str, Any]:
    """Collapse one persona's step rows into an outcome record."""
    steps = row.get("steps") or row.get("per_step") or []
    answered = [s for s in steps if not s.get("no_response")]

    scores = [float(s.get("score", 0.0) or 0.0) for s in answered]
    engagement = str(row.get("engagement") or "").strip().lower()
    if not engagement:
        engagement = str(answered[-1].get("engagement", "engaged")).lower() if answered else "engaged"

    # Drop-off: the scripted step index (1-based) where they went terminal. The closing
    # exchange sits after the scripted steps, so a close never counts as a drop.
    dropped_at_step = row.get("dropped_at_step")
    if dropped_at_step is None:
        for idx, s in enumerate(steps, 1):
            if s.get("is_close"):
                break
            if str(s.get("engagement", "")).lower() in TERMINAL:
                dropped_at_step = idx
                break

    converted = any(bool(s.get("converted")) for s in answered) and engagement != "blocked"

    final_readiness = int(answered[-1].get("purchase_readiness", 0)) if answered else 0

    # Recency-weighted: the outcome matters more than the cold open, so a persona who
    # starts skeptical and ends up converting reads positive, not resistant.
    if scores:
        weights = range(1, len(scores) + 1)
        cumulative = sum(sc * w for sc, w in zip(scores, weights)) / sum(weights)
    else:
        cumulative = 0.0
    if converted:
        cumulative = max(cumulative, 0.4)      # a conversion is a win
    elif engagement == "blocked":
        cumulative = min(cumulative, -0.6)     # a block is an unambiguous hard negative

    objections: list[str] = []
    for s in answered:
        objections.extend(unpack_objection(o)[0] for o in (s.get("objections") or []))

    last = answered[-1] if answered else {}
    return {
        "persona": persona_name(row),
        "cumulative_score": round(cumulative, 4),
        "final_sentiment": "positive" if cumulative > 0.2 else ("negative" if cumulative < -0.2 else "mixed"),
        "converted": converted,
        "purchase_readiness": final_readiness,
        "conversion_probability": readiness_to_probability(final_readiness, engagement, **curve),
        "engagement": engagement,
        "dropped_at_step": dropped_at_step,
        "blocked": engagement == "blocked",
        "objections": objections,
        "verbal_response": last.get("verbal_response", ""),
        "key_concern": last.get("key_concern", ""),
        "what_would_convince": last.get("what_would_convince", ""),
        "steps_heard": len(answered),
        "had_close": any(s.get("is_close") for s in steps),
    }


# --- discovery analysis ------------------------------------------------------------


def saturation(reactions: list[dict], clusters: list[dict]) -> dict[str, Any]:
    """When did the run stop teaching us anything?

    Measured on root CAUSES, not on individual objections. The skill demands that every
    persona voice an objection only they would raise, so distinct phrasings never stop
    arriving - saturating on those would mean a run can never be complete, and the
    dashboard would tell every user to go generate more personas forever.

    What actually saturates is the set of REASONS. Once the last few people stopped
    bringing new kinds of objection, more personas buy you more wording for reasons you
    already have. That is the thematic-saturation standard qualitative research runs on,
    applied at the level where it is true.
    """
    phrasings: list[int] = []
    causes: list[int] = []
    seen_c: set[int] = set()
    seen_k: set[str] = set()
    per_persona: list[tuple[str, int, int]] = []
    for row in reactions:
        name = persona_name(row)
        before_c, before_k = len(seen_c), len(seen_k)
        for i, c in enumerate(clusters):
            if name in c["personas"]:
                seen_c.add(i)
                seen_k.add(c["cause"])
        phrasings.append(len(seen_c))
        causes.append(len(seen_k))
        per_persona.append((name, len(seen_c) - before_c, len(seen_k) - before_k))

    tail = per_persona[-3:] if len(per_persona) >= 3 else per_persona
    tail_causes = sum(k for _, _, k in tail)
    tail_phrasings = sum(p for _, p, _ in tail)

    extra = (f" They did add {tail_phrasings} new ways of saying things you already have, "
             "which is wording, not new information.") if tail_phrasings else ""

    if len(per_persona) < 4:
        verdict = "unknown"
        advice = "too few people to tell whether you have heard every kind of objection yet"
    elif tail_causes == 0:
        verdict = "complete"
        advice = ("the last 3 people raised no new kind of objection." + extra +
                  " More personas will not buy more insight - go fix the copy")
    elif tail_causes == 1:
        verdict = "nearly complete"
        advice = ("the last 3 people surfaced 1 new kind of objection. You are close, "
                  "2-4 more people would confirm it")
    else:
        verdict = "incomplete"
        advice = (f"the last 3 people still surfaced {tail_causes} new kinds of objection. "
                  "Add more personas before trusting this map")
    return {
        "curve": phrasings,
        "cause_curve": causes,
        "per_persona_new": [{"persona": p, "new_phrasings": n, "new_causes": k}
                            for p, n, k in per_persona],
        "tail_new": tail_causes,
        "tail_new_phrasings": tail_phrasings,
        "verdict": verdict,
        "advice": advice,
    }


MATCH_NEW = "new"
MATCH_SHARPER = "sharper"
MATCH_EXPECTED = "expected"


def split_known(clusters: list[dict], baseline: list[str]) -> list[str]:
    """Sort each objection cluster into one of three buckets, in place.

    A binary new-vs-anticipated split cannot be made honest here, and tuning the
    threshold only moves which direction it lies in. The baseline is written in the
    abstract ("too expensive"); the personas answer in the concrete ("$185 is more than
    the last guy charged and he did the roof too"). Demand a textual match and almost
    everything reads as a discovery; accept a shared root cause and almost nothing does.

    So report all three states instead of picking one:

      expected  - textually matches something on the baseline. You called this.
      sharper   - you named the root cause, but not this specific form of it. Still a
                  find: it is the exact sentence a prospect uses for a problem you only
                  described in the abstract.
      new       - no match on either axis. Nobody saw this coming.

    Returns the baseline entries nothing matched.
    """
    entries = [(k, content_tokens(k), classify_objection(k)) for k in baseline]
    for c in clusters:
        # Best match, not first: a textual hit beats a mere shared root cause, and among
        # equals the one sharing the most words wins. Taking the first match instead lets
        # a generic baseline entry absorb a cluster that plainly belongs to another,
        # which then gets reported as "expected but never raised".
        best, best_rank, level = None, (0, 0), MATCH_NEW
        for label, toks, cause in entries:
            textual = similar(c["_tokens"], toks)
            same_cause = cause != "OTHER" and cause == c["cause"]
            if not (textual or same_cause):
                continue
            rank = (2 if textual else 1, len(c["_tokens"] & toks))
            if rank > best_rank:
                best, best_rank = label, rank
                level = MATCH_EXPECTED if textual else MATCH_SHARPER
        c["match_level"] = level
        c["anticipated"] = level != MATCH_NEW
        c["matched_known"] = best
    matched = set()
    for c in clusters:
        for label, toks, cause in entries:
            if similar(c["_tokens"], toks) or (cause != "OTHER" and cause == c["cause"]):
                matched.add(label)
    return [k for k, _, _ in entries if k not in matched]


def grade_impact(cluster_entry: dict, outcomes: dict[str, dict]) -> None:
    """How much did this objection actually cost, judged by what happened to its raisers?

    A theme that ten people mention and shrug off is not the same problem as one that
    three people mention on their way out, and raw mention counts cannot tell them apart.
    """
    raisers = [outcomes[p] for p in cluster_entry["personas"] if p in outcomes]
    if not raisers:
        cluster_entry.update(impact="?", died=0, recovered=0)
        return
    n = len(raisers)
    died = sum(1 for r in raisers if r["engagement"] in GONE or r["purchase_readiness"] <= 2)
    alive = sum(1 for r in raisers if r["converted"] or r["purchase_readiness"] >= 5)

    # Recovered: they raised it, and ended at least 2 points warmer than they were at the
    # moment they raised it. That is the pitch answering an objection in practice.
    lowest_at_raise: dict[str, int] = {}
    for m in cluster_entry.get("evidence", []):
        who, at = m.get("persona"), m.get("readiness")
        if who is None or not isinstance(at, (int, float)):
            continue
        lowest_at_raise[who] = min(lowest_at_raise.get(who, 99), int(at))
    recovered = sum(
        1 for who, at in lowest_at_raise.items()
        if who in outcomes and outcomes[who]["purchase_readiness"] >= at + 2
        and outcomes[who]["engagement"] not in GONE
    )

    if died / n >= 0.6:
        impact = "KILLER"
    elif alive / n >= 0.5:
        impact = "GRUMBLE"
    else:
        impact = "DRAG"
    cluster_entry.update(impact=impact, died=died, recovered=recovered)


# --- crowd aggregates --------------------------------------------------------------



# --- the verdict ---------------------------------------------------------------------
# Four pitches with identical objection counts can need four completely different jobs
# doing. Naming which one it is, from the evidence, is the difference between a report
# and advice.

WANT_PROOF = re.compile(
    r"reference|case stud|proof|example|result|testimonial|vouch|who else|portfolio|"
    r"track record|someone who|before and after|verif|check (you|them)|named client|"
    r"client who|get on the phone|talk to (a|one of|someone)|shipped|cert|"
    r"credential|what you have (done|built)|who you are|prove", re.I)

WANT_SMALLER = re.compile(
    r"smaller|cheaper|less than|trial|audit|first step|starter|sample|taste|pilot|"
    r"test it|try it|payment (plan|option)|split|month to month|just the|"
    r"a few hundred|low.?risk|free", re.I)

WANT_DIFFERENT_ASK = re.compile(
    r"forward|one page|something i can (send|forward|share|give)|write.?up|"
    r"email (my|our|the)|send (me|it to)|no call|without a call|instead of a (call|meeting)|"
    r"in writing|link i can", re.I)

VERDICTS = {
    "CHANNEL": (
        "a deliverability problem, not a copy problem",
        "the sequence is being filtered, deleted or reported before the offer is read",
        "Fix the envelope first: subject line, from-name, the follow-up pattern. Rewriting "
        "the body is wasted effort until more people open it."),
    "TARGETING": (
        "a list problem, not a copy problem",
        "a real slice of these people were never going to buy, whatever you sent them",
        "Tighten the list before the copy. Work out what the people who stayed have in "
        "common, and stop sending to the rest - no rewrite fixes the wrong reader."),
    "PROOF": (
        "an evidence problem, not a wording problem",
        "they believe the problem is real and they do not believe you can fix it",
        "You need one real checkable thing: a named client, a number, a before-and-after. "
        "Nobody can write that for you and no rewrite works around it. Go get one, then "
        "rerun."),
    "OFFER": (
        "an offer-shape problem, not a copy problem",
        "what you are selling is the wrong size or price for the people you are selling to",
        "Put a smaller, cheaper, lower-risk first step in front of the main engagement, "
        "then see whether the same people take that instead. Changing the offer is your "
        "call, not a copy edit."),
    "ASK": (
        "the ask is wrong, the pitch is mostly fine",
        "they would engage, just not with the thing you keep asking for",
        "Change the ask, not the argument. Give them the artifact they actually asked for "
        "and let it do the work the call was supposed to do."),
    "COPY": (
        "ordinary copy work",
        "no single structural problem dominates - the pitch is roughly the right shape",
        "Fix the biggest objection on the map, change one thing, and rerun to see whether "
        "it moved."),
}


def diagnose(n, cause_coverage, objections, opened_per_step, blocked, segments,
             convincers) -> list[dict[str, Any]]:
    """Rank the candidate diagnoses by how much evidence supports each."""
    killers_by_cause: dict[str, int] = {}
    for c in objections:
        if c["impact"] == "KILLER":
            killers_by_cause[c["cause"]] = killers_by_cause.get(c["cause"], 0) + 1

    def asked_for(pattern) -> int:
        return sum(c["persona_count"] for c in convincers if pattern.search(c["label"]))

    scores: dict[str, list] = {k: [0, []] for k in VERDICTS}

    def note(kind, points, text):
        scores[kind][0] += points
        scores[kind][1].append(text)

    # CHANNEL - are they even opening it?
    if opened_per_step and n:
        opened = opened_per_step[0]
        if opened / n < 0.6:
            note("CHANNEL", 2, f"only {opened} of {n} opened the first message at all")
    ch = cause_coverage.get("CHANNEL", 0)
    if ch >= max(2, n * 0.6):
        note("CHANNEL", 4, f"{ch} of {n} objected to the outreach itself rather than the offer")
    elif ch >= max(2, n * 0.3):
        note("CHANNEL", 2, f"{ch} of {n} objected to the outreach itself, not the offer")
    if blocked:
        note("CHANNEL", 2, f"{blocked} marked it as spam, which is a deliverability event")
    if killers_by_cause.get("CHANNEL"):
        note("CHANNEL", 1, f"{killers_by_cause['CHANNEL']} of the deal-killers were about the "
                           "message itself")

    # TARGETING - were these ever the right people?
    fit = cause_coverage.get("FIT", 0)
    if fit >= max(2, n * 0.5):
        note("TARGETING", 4, f"{fit} of {n} said wrong person or wrong problem")
    elif fit >= max(2, n * 0.2):
        note("TARGETING", 2, f"{fit} of {n} said wrong person or wrong problem")
    live = [s for s in segments.values() if s["n"] >= 2]
    if len(live) >= 2:
        spread = max(s["avg_score"] for s in live) - min(s["avg_score"] for s in live)
        if spread >= 0.5:
            best = max(live, key=lambda s: s["avg_score"])
            worst = min(live, key=lambda s: s["avg_score"])
            note("TARGETING", 2,
                 f"{best['label']} averaged {best['avg_score']:+.2f} and {worst['label']} "
                 f"{worst['avg_score']:+.2f} - the same copy, opposite results")
    if killers_by_cause.get("FIT"):
        note("TARGETING", 1, f"{killers_by_cause['FIT']} deal-killers were fit objections")

    # PROOF - do they believe you?
    proof_asks = asked_for(WANT_PROOF)
    if proof_asks >= 2:
        note("PROOF", 3, f"{proof_asks} people told you outright that evidence would close them")
    elif proof_asks:
        note("PROOF", 1, "someone asked for evidence they could check")
    tr = cause_coverage.get("TRUST", 0)
    if tr >= max(2, n * 0.6):
        note("PROOF", 4, f"{tr} of {n} of them - nearly the whole room - did not believe you")
    elif tr >= max(2, n * 0.3):
        note("PROOF", 2, f"{tr} of {n} raised a trust objection")
    tk = killers_by_cause.get("TRUST", 0)
    if tk >= 3:
        note("PROOF", 2, f"{tk} separate deal-killers were about believing you")
    elif tk:
        note("PROOF", 1, f"{tk} deal-killers were about believing you")

    # OFFER - right thing, wrong size?
    smaller = asked_for(WANT_SMALLER)
    if smaller >= 2:
        note("OFFER", 3, f"{smaller} people asked for a smaller or cheaper way in")
    elif smaller:
        note("OFFER", 1, "someone asked for a smaller first step")
    if killers_by_cause.get("PRICE"):
        note("OFFER", 2, f"{killers_by_cause['PRICE']} deal-killers were about the price")

    # ASK - would they engage with something else?
    diff_ask = asked_for(WANT_DIFFERENT_ASK)
    if diff_ask >= 2:
        note("ASK", 3, f"{diff_ask} people wanted something they could read or forward "
                       "rather than the thing you asked for")
    elif diff_ask:
        note("ASK", 1, "someone wanted a different kind of next step")

    note("COPY", 1, "nothing structural dominates the map")

    out = []
    for kind, (score, evidence) in scores.items():
        if kind == "COPY" or score >= 3:
            headline, means, do = VERDICTS[kind]
            out.append({"kind": kind, "score": score, "headline": headline,
                        "means": means, "do": do, "evidence": evidence})
    out.sort(key=lambda d: -d["score"])
    # COPY is only the answer when nothing else scored.
    if len(out) > 1:
        out = [d for d in out if d["kind"] != "COPY"]
    return out[:3]


def build_report(brief: dict, personas: list[dict], reactions: list[dict],
                 curve: dict[str, float], run_dir: Path | None = None) -> dict:
    pitch_steps = brief.get("pitch_steps") or []
    n_steps = len(pitch_steps)
    known = brief.get("_known") or []
    results = [score_persona(r, curve) for r in reactions]
    total = len(results)

    by_name = {str(p.get("name", "")).strip(): p for p in personas}
    outcomes = {r["persona"]: r for r in results}

    conversions = sum(1 for r in results if r["converted"])
    expected = sum(r["conversion_probability"] for r in results)

    receptive = [r for r in results if r["cumulative_score"] > 0.3]
    uncertain = [r for r in results if -0.3 <= r["cumulative_score"] <= 0.3]
    resistant = [r for r in results if r["cumulative_score"] < -0.3]

    left_count = sum(1 for r in results if r["engagement"] == "left")
    blocked_count = sum(1 for r in results if r["blocked"])

    # --- the deliverable: what did they object to, and was any of it new? ---
    objection_items: list[tuple] = []
    concern_pairs: list[tuple[str, str]] = []
    convince_pairs: list[tuple[str, str]] = []
    for row, res in zip(reactions, results):
        step_no = 0
        for s in (row.get("steps") or row.get("per_step") or []):
            if s.get("no_response"):
                continue
            step_no += 1
            meta = {
                "step": step_no,
                "readiness": s.get("purchase_readiness"),
                "said": str(s.get("verbal_response") or "")[:220],
            }
            for o in (s.get("objections") or []):
                text, tagged, theme = unpack_objection(o)
                objection_items.append(
                    (res["persona"], text, dict(meta, cause=tagged, theme=theme)))
            if s.get("key_concern"):
                concern_pairs.append((res["persona"], str(s["key_concern"])))
            if s.get("what_would_convince"):
                convince_pairs.append((res["persona"], str(s["what_would_convince"])))

    objections = cluster(objection_items)
    for c in objections:
        c["cause"] = resolve_cause(c)
        grade_impact(c, outcomes)
    unraised_known = split_known(objections, known)
    concerns = cluster(concern_pairs)
    unwinnable = sorted({p for p, t in convince_pairs if NOTHING_RE.match(t)})
    convincers = cluster([(p, t) for p, t in convince_pairs if not NOTHING_RE.match(t)])

    sat = saturation(reactions, objections)

    cause_coverage: dict[str, int] = {c: 0 for c in CAUSES}
    cause_coverage["OTHER"] = 0
    for c in objections:
        cause_coverage[c["cause"]] = cause_coverage.get(c["cause"], 0) + c["persona_count"]
    blind_spots = [c for c in CAUSES if cause_coverage[c] == 0]

    # Attention funnel + per-step aggregates, over the scripted steps only.
    listening_per_step: list[int] = []
    opened_per_step: list[int] = []
    step_data: list[dict[str, Any]] = []
    for idx in range(n_steps):
        heard = 0
        opened = 0
        step_scores: list[float] = []
        emotions: list[tuple[str, str]] = []
        pos = neg = mix = 0
        for row, res in zip(reactions, results):
            steps = row.get("steps") or row.get("per_step") or []
            scripted = [s for s in steps if not s.get("is_close")]
            if idx >= len(scripted):
                continue
            s = scripted[idx]
            if s.get("no_response"):
                continue
            heard += 1
            if str(s.get("engagement", "")).strip().lower() in LISTENING:
                opened += 1
            sc = float(s.get("score", 0.0) or 0.0)
            step_scores.append(sc)
            if s.get("emotional_response"):
                emotions.append((res["persona"], str(s["emotional_response"])))
            if sc > 0.3:
                pos += 1
            elif sc < -0.3:
                neg += 1
            else:
                mix += 1
        listening_per_step.append(heard)
        opened_per_step.append(opened)
        step_data.append({
            "step": idx + 1,
            "listeners": heard,
            "opened": opened,
            "avg_score": round(sum(step_scores) / len(step_scores), 3) if step_scores else 0.0,
            "distribution": {"pos": pos, "mix": mix, "neg": neg},
            "top_emotions": [{"text": c["label"], "count": c["persona_count"]}
                             for c in cluster(emotions)[:3]],
        })

    # The leak: biggest fall in listeners between consecutive steps.
    leak = None
    for idx in range(n_steps - 1):
        lost = opened_per_step[idx] - opened_per_step[idx + 1]
        if lost > 0 and (leak is None or lost > leak["lost"]):
            leak = {"after_step": idx + 1, "lost": lost,
                    "from": opened_per_step[idx], "to": opened_per_step[idx + 1]}

    drop_steps: dict[int, int] = {}
    for r in results:
        if r["dropped_at_step"]:
            drop_steps[r["dropped_at_step"]] = drop_steps.get(r["dropped_at_step"], 0) + 1

    # Buyer-fit segments and how each actually performed.
    segments: dict[str, dict[str, Any]] = {}
    for r in results:
        persona = by_name.get(r["persona"], {})
        fit = buyer_fit_score(persona) if persona else 0.5
        seg_id, label = segment_of(fit)
        seg = segments.setdefault(seg_id, {"label": label, "n": 0, "converted": 0,
                                           "expected": 0.0, "score_sum": 0.0, "members": []})
        seg["n"] += 1
        seg["converted"] += int(r["converted"])
        seg["expected"] += r["conversion_probability"]
        seg["score_sum"] += r["cumulative_score"]
        seg["members"].append(r["persona"])
        r["buyer_fit"] = fit
        r["segment"] = label
    for seg in segments.values():
        seg["expected_rate"] = round(seg["expected"] / seg["n"], 3)
        seg["conversion_rate"] = round(seg["converted"] / seg["n"], 3)
        seg["avg_score"] = round(seg["score_sum"] / seg["n"], 3)
        del seg["score_sum"], seg["expected"]

    # Who is still gettable: didn't convert, didn't leave, and said what would close them.
    winnable = sorted(
        (r for r in results
         if not r["converted"] and r["engagement"] not in GONE and r["what_would_convince"]),
        key=lambda r: -r["purchase_readiness"],
    )

    ranked = sorted(results, key=lambda r: r["cumulative_score"])
    quotes = [
        {"persona": r["persona"], "score": r["cumulative_score"], "quote": r["verbal_response"][:200]}
        for r in (ranked[:2] + ranked[-2:]) if r["verbal_response"]
    ]

    new_objections = [c for c in objections if c["match_level"] == MATCH_NEW]
    sharper_objections = [c for c in objections if c["match_level"] == MATCH_SHARPER]
    expected_objections = [c for c in objections if c["match_level"] == MATCH_EXPECTED]

    # The single objection most worth answering: weighted by how many raised it and how
    # badly it hurt them.
    impact_weight = {"KILLER": 3, "DRAG": 2, "GRUMBLE": 1, "?": 1}
    worst = max(objections,
                key=lambda c: (impact_weight.get(c["impact"], 1) * c["persona_count"],
                               cause_coverage.get(c["cause"], 0),
                               c["persona_count"])) if objections else None

    replied = sum(1 for row in reactions
                  for st in (row.get("steps") or [])
                  if str(st.get("verbal_response") or "").strip())
    chan = brief.get("channel") or resolve_channel(brief)
    realism = realism_check(chan, total,
                            opened_per_step[0] if opened_per_step else 0,
                            sum(1 for row in reactions
                                if any(str(st.get("verbal_response") or "").strip()
                                       for st in (row.get("steps") or []))),
                            observed_rates(run_dir, chan) if run_dir else {})

    verdicts = diagnose(total, cause_coverage, objections, opened_per_step,
                        blocked_count, segments, convincers)

    headline = build_headline(total, objections, new_objections, sharper_objections,
                              worst, leak, convincers, sat, bool(known), verdicts)

    # `evidence` and `_tokens` are working state - everything they were needed for is
    # already folded into examples / first_step / impact / recovered, and keeping them
    # would triple the size of report.json for no reader.
    def strip_tokens(cs: list[dict]) -> list[dict]:
        return [{k: v for k, v in c.items() if k not in ("_tokens", "evidence")} for c in cs]

    return {
        "run": brief.get("slug") or brief.get("name") or "",
        "mode": brief.get("mode", "dm"),
        "channel": brief.get("channel") or resolve_channel(brief),
        "realism": realism,
        "recon": bool(brief.get("recon")),
        "goal": brief.get("goal", ""),
        "audience": brief.get("audience", ""),
        "has_personas": bool(personas),
        "n": total,
        "n_steps": n_steps,
        "headline": headline,
        "diagnosis": verdicts,
        "known_objections": known,
        "known_source": brief.get("_known_source", ""),
        "unraised_known": unraised_known,
        "objections": strip_tokens(objections),
        "new_objections": strip_tokens(new_objections),
        "sharper_objections": strip_tokens(sharper_objections),
        "expected_objections": strip_tokens(expected_objections),
        "anticipated_objections": strip_tokens([c for c in objections if c["anticipated"]]),
        "worst_objection": strip_tokens([worst])[0] if worst else None,
        "cause_coverage": cause_coverage,
        "blind_spots": blind_spots,
        "saturation": sat,
        "top_concerns": strip_tokens(concerns[:6]),
        "top_convince": strip_tokens(convincers[:6]),
        "nothing_would_convince": unwinnable,
        "conversion_rate": round(conversions / total, 3),
        "expected_conversion_rate": round(expected / total, 3),
        "conversions": conversions,
        "expected_conversions": round(expected, 2),
        "avg_sentiment": round(sum(r["cumulative_score"] for r in results) / total, 3),
        "receptive": len(receptive),
        "uncertain": len(uncertain),
        "resistant": len(resistant),
        "left": left_count,
        "blocked": blocked_count,
        "heard_full_pitch": total - left_count - blocked_count,
        "listening_per_step": listening_per_step,
        "opened_per_step": opened_per_step,
        "step_data": step_data,
        "leak": leak,
        "drop_steps": drop_steps,
        "segments": segments,
        "winnable": [
            {"persona": r["persona"], "readiness": r["purchase_readiness"],
             "wants": r["what_would_convince"], "concern": r["key_concern"]}
            for r in winnable[:6]
        ],
        "quotes": quotes,
        "personas": results,
        "curve": curve,
    }


def build_headline(n, objections, new_objections, sharper, worst, leak, convincers, sat,
                   has_baseline=True, verdicts=None):
    """The four things the user needs before reading anything else, in plain words."""
    if not objections:
        summary = ("Nobody objected to anything, which is almost never good news - it usually "
                   "means the personas were pushovers or the pitch was too vague to argue with.")
    elif not has_baseline:
        summary = (f"{n} people raised {len(objections)} separate objections. Nothing to "
                   "compare them against - the brief listed no expected objections, so none "
                   "of them can be called a discovery.")
    else:
        kinds = len({c["cause"] for c in objections})
        summary = (f"{n} people raised {len(objections)} separate objections, across "
                   f"{kinds} root causes. {len(new_objections)} came out of nowhere, and "
                   f"{len(sharper)} are sharper versions of something you had only named "
                   "in the abstract.")

    biggest = None
    if worst:
        biggest = {
            "label": worst["label"],
            "cause": worst["cause"],
            "impact": worst["impact"],
            "persona_count": worst["persona_count"],
        }

    # One next action, chosen mechanically so it never turns into a list of maybes.
    top = (verdicts or [{}])[0]
    if sat.get("verdict") == "incomplete":
        action = "Add personas first - you have not heard the whole objection map yet."
    elif top.get("kind") in ("PROOF", "TARGETING", "OFFER", "ASK") and top.get("score", 0) >= 4:
        action = f"This is {top['headline']}. {top['do']}"
    elif leak and n and leak["lost"] / n >= 0.3:
        where = ("the opener" if leak["after_step"] == 1
                 else f"the step before the drop, step {leak['after_step']}")
        action = (f"Fix {where}. It lost {leak['lost']} of {n} people between step "
                  f"{leak['after_step']} and step {leak['after_step'] + 1}, and nothing "
                  "later in the sequence matters until it stops leaking.")
    elif worst and worst["impact"] == "KILLER":
        raisers, gone = worst["persona_count"], worst["died"]
        tail = ("The one person who raised it was gone by the end."
                if raisers == 1 else
                f"{gone} of the {raisers} who raised it were gone by the end.")
        action = (f"Answer this one, in the copy, before the ask: "
                  f"\"{worst['label'][:60]}\". {tail}")
    elif convincers:
        action = (f"They told you the fix: \"{convincers[0]['label'][:70]}\" "
                  f"({convincers[0]['persona_count']} of {n} asked for it).")
    elif worst:
        action = f"Start with the most common objection: \"{worst['label'][:60]}\"."
    else:
        action = "Nothing actionable came back. Regenerate a rougher audience and rerun."

    return {
        "summary": summary,
        "biggest_objection": biggest,
        "leak_step": leak["after_step"] if leak else None,
        "map_complete": sat.get("verdict"),
        "do_this_first": action,
    }


# --- rendering ---------------------------------------------------------------------


def bar(value: float, width: int = 24, lo: float = -1.0, hi: float = 1.0) -> str:
    frac = (max(lo, min(hi, value)) - lo) / (hi - lo)
    filled = round(frac * width)
    return "#" * filled + "." * (width - filled)


def wrapped(text: str, indent: str = "      ", width: int = WIDTH) -> list[str]:
    body = textwrap.wrap(str(text).strip(), width=max(20, width - len(indent)))
    return [indent + line for line in body] if body else []


def clip(text: str, width: int) -> str:
    """Truncate on a word boundary - a label cut mid-word reads as a rendering bug."""
    text = str(text).strip()
    if len(text) <= width:
        return text
    cut = text[:width - 3]
    space = cut.rfind(" ")
    return (cut[:space] if space > width // 2 else cut).rstrip(" ,.;:") + "..."


def render(rep: dict) -> str:
    n = rep["n"]
    mode = rep["mode"]
    ch = rep.get("channel") or {"name": mode, "states": DEFAULT_STATES.get(mode, {}),
                                "opened_verb": "engaged"}
    st = ch.get("states") or {}
    out: list[str] = []
    add = out.append

    def rule(char: str = "=") -> None:
        add(char * WIDTH)

    def people(count: int) -> str:
        return f"{count} person" if count == 1 else f"{count} people"

    def plural(count: int, word: str) -> str:
        return f"{count} {word}" + ("" if count == 1 else "s")

    def others(names: list[str], limit: int = 3) -> str:
        shown = ", ".join(names[:limit])
        rest = len(names) - limit
        return shown + (f", +{rest} more" if rest > 0 else "")

    add(f"CROWDFLOW - {ch.get('name', mode)} - {people(n)} through "
        f"{plural(rep['n_steps'], 'step')}")
    if rep["goal"]:
        for line in wrapped(f"trying to get them to: {rep['goal']}", indent="  "):
            add(line)
    add("")

    # ---- 1. the four-line answer ----
    h = rep["headline"]
    rule()
    add("THE SHORT VERSION")
    rule()
    for line in wrapped(h["summary"], indent="  "):
        add(line)
    add("")
    if h["biggest_objection"]:
        b = h["biggest_objection"]
        add(f"  Hurt the most  : {b['cause']}, graded {b['impact']}")
        for line in wrapped(f'"{b["label"]}"', indent="                   "):
            add(line)
        for line in wrapped(f"said by {b['persona_count']} of {n} - "
                            f"{IMPACT_MEANING.get(b['impact'], '')}",
                            indent="                   "):
            add(line)
    if h["leak_step"]:
        lk = rep["leak"]
        add(f"  Lost them at   : after step {h['leak_step']} "
            f"({lk['from']} {ch.get('opened_verb', 'engaged')} it, then {lk['to']})")
    else:
        add("  Lost them at   : nowhere in particular - attention held to the end")
    add(f"  Heard it all?  : {h['map_complete']}")
    for line in wrapped(rep["saturation"]["advice"], indent="                   "):
        add(line)
    add("")
    add("  DO THIS FIRST")
    for line in wrapped(h["do_this_first"], indent="    "):
        add(line)
    add("")

    # ---- 1a. the stats block, ready to paste ----
    # Printed rather than left to be reconstructed, because a delivery that rebuilds its
    # own numbers rebuilds them differently every time, and inconsistent stats are the
    # fastest way to look unserious.
    rc = rep.get("realism") or {}
    st_words = ch.get("states") or {}
    counts = []
    if rep["step_data"]:
        first = rep["step_data"][0]
        counts.append(f"{first.get('opened', 0)} {ch.get('opened_verb', 'engaged')}")
    replied = sum(1 for p in rep["personas"] if p.get("verbal_response"))
    counts.append(f"{replied} replied")
    never = n - (rep["step_data"][0].get("opened", 0) if rep["step_data"] else 0)
    if never > 0:
        counts.append(f"{never} {st_words.get('tuned_out', 'never engaged')}")
    if rep["left"]:
        counts.append(f"{rep['left']} {st_words.get('left', 'left')}")
    if rep["blocked"]:
        counts.append(f"{rep['blocked']} {st_words.get('blocked', 'blocked')}")

    killers = sum(1 for c in rep["objections"] if c["impact"] == "KILLER")
    causes_hit = len({c["cause"] for c in rep["objections"]})

    def stat(label: str, text: str) -> None:
        """Label in a fixed column, continuation lines hanging under the value."""
        pad = "  " + label.ljust(12)
        for i, line in enumerate(wrapped(text, indent=" " * len(pad))):
            add((pad + line.strip()) if i == 0 else line)

    rule()
    add("STATS - paste this block into the delivery verbatim")
    rule()
    stat("Audience", f"{n} people, {ch.get('name', mode)}, "
                     f"{plural(rep['n_steps'], 'step')}")
    stat("Reach", " / ".join(counts))
    new_n = len(rep["new_objections"])
    stat("Objections",
         f"{len(rep['objections'])} across {causes_hit} root causes, "
         f"{killers} deal-killer{'' if killers == 1 else 's'}"
         + (f", {new_n} unforeseen" if rep["known_objections"] else ""))
    sat_v = rep["saturation"]["verdict"]
    curve = rep["saturation"].get("cause_curve") or []
    settled = next((i + 1 for i in range(len(curve) - 1)
                    if curve[i] == curve[-1]), len(curve))
    stat("Confidence", f"map {sat_v}"
         + (f", settled by person {settled}" if sat_v == "complete" else ""))
    if rc.get("flags"):
        stat("Realism", "ran hot for this channel, so trust the objections more than "
                        "the rates")
    elif rc.get("n"):
        stat("Realism", f"within normal range for {ch.get('name', mode)}")
    add("")

    # ---- 1b. the verdict: what KIND of job is this ----
    if rep.get("diagnosis"):
        rule()
        add("WHAT KIND OF PROBLEM THIS IS")
        rule()
        for i, d in enumerate(rep["diagnosis"]):
            lead = "MOST LIKELY" if i == 0 else "ALSO"
            add(f"  {lead}: {d['kind']} - {d['headline']}")
            for line in wrapped(d["means"], indent="      "):
                add(line)
            for e in d["evidence"]:
                for j, line in enumerate(wrapped(e, indent="        ")):
                    add(("      - " + line.strip()) if j == 0 else line)
            add("      DO:")
            for line in wrapped(d["do"], indent="        "):
                add(line)
            add("")
        add("  This is pattern-matching on the map, not a verdict. Read the objections")
        add("  below and overrule it if it has the wrong end of the stick.")
        add("")

    # ---- 2. the deliverable ----
    new_objs = rep["new_objections"]
    rule()
    add("EVERY OBJECTION THEY RAISED")
    rule()
    add("  [IMPACT] how many raised it | root cause | which step it showed up")
    add("  KILLER = raisers mostly ended dead    DRAG = cost warmth, survived")
    add("  GRUMBLE = raised it and stayed interested anyway")
    add("")

    def show_objection(c: dict) -> None:
        step = f"first heard at step {c['first_step']}" if c.get("first_step") else ""
        add(f"  [{c['impact']:<7}] {c['persona_count']:>2}/{n}  {c['cause']:<7} {step}")
        for ex in c["examples"][:2]:
            for line in wrapped(f'"{ex}"', indent="      "):
                add(line)
        note = ""
        if c["recovered"]:
            note = (f" - {c['recovered']} of them warmed up again afterwards, so this one is "
                    "answerable")
        elif c["impact"] == "KILLER":
            note = f" - {c['died']} of them never came back from it"
        for line in wrapped(f"{others(c['personas'])}{note}", indent="      "):
            add(line)
        add("")

    # Within a bucket, lead with what did the most damage - not what the most people
    # happened to say. A KILLER two people raised outranks a GRUMBLE five did.
    weight = {"KILLER": 3, "DRAG": 2, "GRUMBLE": 1, "?": 1}

    def by_damage(entries: list[dict]) -> list[dict]:
        return sorted(entries, key=lambda c: (-weight.get(c["impact"], 1) * c["persona_count"],
                                              -c["persona_count"]))

    def section(title: str, entries: list[dict], limit: int, empty: str = "") -> None:
        if not entries and not empty:
            return
        shown = min(len(entries), limit)
        more = f", worst {shown} shown" if shown < len(entries) else ""
        for i, ln in enumerate(wrapped(f"--- {title} ({len(entries)}{more}) ---",
                                       indent="  ")):
            add(ln if i == 0 else "      " + ln.strip())
        add("")
        if not entries:
            add(f"      {empty}")
            add("")
        for c in by_damage(entries)[:limit]:
            show_objection(c)

    if not rep["objections"]:
        add("  Nobody objected to anything. That is not a good sign - it usually means the")
        add("  personas were too agreeable or the pitch was too vague to disagree with.")
        add("")
    elif not rep["known_objections"]:
        add("  (no expected list in brief.json, so nothing can be marked new - add")
        add("   known_objections or predicted_objections next run to sharpen this)")
        add("")
        for c in by_damage(rep["objections"])[:14]:
            show_objection(c)
    else:
        add(f"  Measured against {rep['known_source']} - {len(rep['known_objections'])} "
            "objections expected going in.")
        add("")
        section("OUT OF NOWHERE - nobody predicted these", new_objs, 10,
                empty="(none - every objection traced back to something you expected)")
        section("SHARPER THAN YOU PUT IT - right cause, unexpected form",
                rep["sharper_objections"], 8)
        section("CALLED IT - predicted almost word for word",
                rep["expected_objections"], 6)

    if rep.get("unraised_known"):
        add("  --- EXPECTED, BUT NOTHING MATCHED IT ---")
        for k in rep["unraised_known"]:
            for line in wrapped(k, indent="      "):
                add(line)
        add("      Nothing anyone said lined up with these. That usually means the pitch")
        add("      handles it or the audience cannot produce it - but the matching is")
        add("      word-based, so check by eye before crediting the copy. A paraphrase")
        add("      of one of these can slip through and show up above as a discovery.")
        add("")

    # ---- 3. what the objections mean, grouped ----
    rule()
    add("WHAT THIS ADDS UP TO - the same objections grouped by what is actually wrong")
    rule()
    ranked_causes = sorted(rep["cause_coverage"].items(), key=lambda kv: -kv[1])
    for cause, count in ranked_causes:
        if not count:
            continue
        meaning, cure = CAUSE_MEANING.get(cause, ("", ""))
        for i, ln in enumerate(wrapped(f"{cause} - {people(count)} - {meaning}",
                                       indent="  ")):
            add(ln if i == 0 else "      " + ln.strip())
        for c in [o for o in rep["objections"] if o["cause"] == cause][:4]:
            add(f"      {c['persona_count']:>2}x [{c['impact']}] {clip(c['label'], 56)}")
        for line in wrapped(f"FIX: {cure}", indent="      "):
            add(line)
        add("")
    for cause in rep["blind_spots"]:
        add(f"  NOBODY SAID {cause}:")
        for line in wrapped(CAUSE_BLIND_SPOT[cause], indent="      "):
            add(line)
    if rep["blind_spots"]:
        add("")
    add("  (causes come from the model where it tagged them and a keyword guess where")
    add("   it did not - read the objections and overrule any that are wrong)")
    add("")

    # ---- 4. their own words on the fix ----
    if rep["top_convince"] or rep["nothing_would_convince"]:
        rule()
        add("WHAT THEY SAID WOULD CHANGE THEIR MIND - the cheapest fix in the data")
        rule()
        for c in rep["top_convince"][:5]:
            add(f"  {c['persona_count']:>2}/{n}  {clip(c['label'], 66)}")
        if rep["nothing_would_convince"]:
            for ln in wrapped(f"{len(rep['nothing_would_convince'])}/{n}  said nothing would "
                              f"convince them: {others(rep['nothing_would_convince'])}",
                              indent="  "):
                add(ln)
        add("  (if they ask for proof or results, YOU have to supply a real one - never")
        add("   invent a customer to satisfy this)")
        add("")

    if rep["top_concerns"]:
        add("STILL ON THEIR MIND AT THE END")
        for c in rep["top_concerns"][:4]:
            add(f"  {c['persona_count']:>2}/{n}  {clip(c['label'], 66)}")
        add("")

    # ---- 5. where it fell apart ----
    rule()
    add("WHERE THE ROOM EMPTIED")
    rule()
    verb = ch.get("opened_verb", "engaged")
    add(f"  bar = how many actually {verb} it. 'sent' counts everyone it reached,")
    add(f"  including the people who never did ({st.get('tuned_out', 'tuned out')}).")
    for s in rep["step_data"]:
        opened = s.get("opened", s["listeners"])
        pct = opened / n * 100 if n else 0
        d = s["distribution"]
        held = round(opened / n * 20) if n else 0
        add(f"  step {s['step']}  {'#' * held}{'.' * (20 - held)}  {opened:>2}/{n} {verb} "
            f"({pct:3.0f}%)  sent {s['listeners']:>2}  mood {s['avg_score']:+.2f}")
    add(f"  {rep['left']} {st.get('left', 'left')}, {rep['blocked']} "
        f"{st.get('blocked', 'blocked')}, {rep['heard_full_pitch']}/{n} still there "
        "at the end")
    if rep["leak"]:
        lk = rep["leak"]
        add(f"  >> BIGGEST LEAK: {lk['lost']} people who {verb} step {lk['after_step']} "
            f"did not {'open' if mode == 'email' else 'engage with'} step "
            f"{lk['after_step'] + 1}")
        add(f"     ({lk['from']} -> {lk['to']}). Fix step {lk['after_step']} before "
            "anything upstream of it.")
    elif rep["drop_steps"]:
        worst = max(rep["drop_steps"], key=rep["drop_steps"].get)
        for line in wrapped(f">> No leak between steps, but {rep['drop_steps'][worst]} went "
                            f"terminal at step {worst} - that is where they decided they "
                            "were done.", indent="  "):
            add(line)
    else:
        add("  >> No attention leak. If the mood scores are low they stayed but soured,")
        add("     which is a tone and content problem, not an attention one.")
    add("")

    rc = rep.get("realism") or {}
    if rc.get("flags"):
        add("  !! REALISM CHECK - this run is more optimistic than the real channel:")
        for f in rc["flags"]:
            for i, line in enumerate(wrapped(f, indent="         ")):
                add(("       - " + line.strip()) if i == 0 else line)
        add("     Treat the objection map as softer than reality: the people who would")
        add("     have ignored you are the ones whose reasons are missing.")
        add("")

    if rep["winnable"]:
        add("STILL WINNABLE - did not convert, did not leave, told you what they need")
        for w in rep["winnable"][:5]:
            add(f"  readiness {w['readiness']:>2}/10  {w['persona']}")
            for ln in wrapped(w["wants"], indent="                   "):
                add(ln)
        add("")

    if rep["quotes"]:
        add("THE COLDEST AND THE WARMEST")
        for q in rep["quotes"]:
            add(f"  ({q['score']:+.2f}) {q['persona']}:")
            for line in wrapped(f'"{q["quote"][:180]}"', indent="        "):
                add(line)
        add("")

    if rep["segments"] and rep.get("has_personas"):
        add("WHO OBJECTED - by how good a buyer they were to begin with")
        order = {seg_id: i for i, (seg_id, _, _) in enumerate(SEGMENTS)}
        for seg_id, seg in sorted(rep["segments"].items(), key=lambda kv: order.get(kv[0], 99)):
            add(f"  {seg['label']:<15} n={seg['n']:<3} mood {seg['avg_score']:+.2f}  "
                f"said yes {seg['converted']}/{seg['n']}")
        add("  (one segment alive and another dead is an aiming problem, not copy)")
        add("")

    # ---- 6. the numbers, deliberately last ----
    if not rep["recon"]:
        add("-" * WIDTH)
        add("RELATIVE NUMBERS - for comparing runs, NOT for forecasting a campaign")
        add("-" * WIDTH)
        add(f"  expected close rate   {rep['expected_conversion_rate'] * 100:5.1f}%   "
            f"({rep['expected_conversions']:.1f} of {n})")
        add(f"  said yes in-sim       {rep['conversion_rate'] * 100:5.1f}%   "
            f"({rep['conversions']} of {n})")
        add(f"  avg mood              {rep['avg_sentiment']:+.3f}   [{bar(rep['avg_sentiment'])}]")
        add(f"  receptive {rep['receptive']} | uncertain {rep['uncertain']} | "
            f"resistant {rep['resistant']}")
        add("  These are simulated people. Quote them against another RUN (compare.py), never")
        add(f"  to a client as a forecast. At n={n}, one person = {100 / n:.0f} points.")

    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser(description="Score a Crowdflow run.")
    ap.add_argument("run_dir", type=Path)
    ap.add_argument("--json", action="store_true", help="print report.json only")
    ap.add_argument("--numbers", action="store_true",
                    help="show the conversion rates even on a recon run")
    ap.add_argument("--ceiling", type=float, default=DEFAULT_CEILING)
    ap.add_argument("--midpoint", type=float, default=DEFAULT_MIDPOINT)
    ap.add_argument("--steepness", type=float, default=DEFAULT_STEEPNESS)
    args = ap.parse_args()

    curve = {"ceiling": args.ceiling, "midpoint": args.midpoint, "steepness": args.steepness}
    brief, personas, reactions = load_run(args.run_dir)
    report = build_report(brief, personas, reactions, curve, args.run_dir)

    out_path = args.run_dir / "report.json"
    out_path.write_text(json.dumps(report, indent=2))

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        if args.numbers:
            report = dict(report, recon=False)
        print(render(report))
        print(f"\nwrote {out_path}")


if __name__ == "__main__":
    main()
