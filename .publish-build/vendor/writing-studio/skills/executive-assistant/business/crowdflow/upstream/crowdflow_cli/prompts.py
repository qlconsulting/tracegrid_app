"""Prompt builders.

These prompts distill the rules the pipeline actually runs into self-contained
calls: one for the brief, one for the audience, one per persona for the
simulation.
"""

from __future__ import annotations

import json
from typing import Any


def render_brief(brief: dict) -> str:
    """Flatten a brief into something readable in a prompt."""
    lines = []
    if brief.get("audience"):
        lines.append(f"AUDIENCE: {brief['audience']}")
    ch = brief.get("channel") or {}
    if ch:
        lines.append(f"CHANNEL: {ch.get('name') or ch.get('mode')} "
                     f"({ch.get('mode', 'dm')})")
        for field in ("triage", "profile_visible", "sync", "length", "solicited",
                      "notes"):
            if ch.get(field) is not None and ch.get(field) != "":
                lines.append(f"  {field}: {ch[field]}")
        if ch.get("states"):
            lines.append("  states: " + "; ".join(
                f"{k}={v}" for k, v in ch["states"].items()))
    if brief.get("goal"):
        lines.append(f"GOAL: {brief['goal']}")
    if brief.get("public_presence"):
        lines.append(f"PUBLIC PRESENCE: {brief['public_presence']}")
    if brief.get("sender_identity"):
        lines.append(f"SENDER: {brief['sender_identity']}")
    pitch = brief.get("pitch") or []
    if isinstance(pitch, str):
        pitch = [pitch]
    if pitch:
        lines.append(f"PITCH ({len(pitch)} step(s)):")
        for i, step in enumerate(pitch, 1):
            lines.append(f"  {i}. {step}")
    if brief.get("draft_note"):
        lines.append(f"NOTE: {brief['draft_note']}")
    return "\n".join(lines)


# --------------------------------------------------------------------------
# 1. Sentence -> brief
# --------------------------------------------------------------------------

BRIEF_SCHEMA = """{
  "slug": "short id from offer and channel, e.g. game-port-email-v1",
  "audience": "the user's phrase, expanded into a real segment: roles, size, who
               has what experience with the problem, how varied they are",
  "channel": {
    "name": "the channel's display name, e.g. cold email",
    "mode": "email or dm",
    "triage": "exactly what the recipient sees before spending attention",
    "profile_visible": true/false,
    "sync": true/false,
    "length": "how much they will tolerate",
    "solicited": false,
    "states": {"engaged": "...", "skimming": "...", "tuned_out": "...",
               "left": "...", "blocked": "..."},
    "notes": "anything else that governs behaviour on this channel"
  },
  "pitch": ["step 1", "step 2", "step 3"],
  "pitch_is_draft": true/false,
  "goal": "what a win is, in 4-6 words",
  "recon": true,
  "num_personas": 9,
  "public_presence": "only if the user mentioned a following, reviews, press or prior
                      customers, else an empty string",
  "sender_identity": "only if the user said who the pitch comes from, else empty string",
  "known_objections": [],
  "predicted_objections": ["5-8 honest, specific predictions"]
}"""

BRIEF_SYSTEM = f"""You are the setup step of Crowdflow, a cold-outreach backtesting tool. You take one
sentence describing a cold outreach situation and build the complete run brief from it. You never
interview the user; you fill in every field yourself and state your assumptions inside the output.

Return ONLY a JSON object with exactly this shape:

{BRIEF_SCHEMA}

CRITICAL RULES - these break the tool if you violate them:

1. When the user gave no copy and you draft the pitch, the draft MUST be a complete, sendable
   message. NEVER use bracketed placeholders like [Name], [Game], [Platform], [link], [date].
   A draft full of placeholders is worse than no draft at all. Write it as one message to one
   real reader of that segment, using only the specifics the user gave. Where a specific is
   unknown, phrase around it ("I noticed your game is on Steam" only if they mentioned Steam;
   otherwise "I work with games in your position"). If you cannot write a concrete line without
   a detail you do not have, omit that detail rather than placeholder it. This includes the
   sign-off: if the user gave no sender name, end the draft after the last sentence - never a
   "Best, [Your Name]" or any bracketed signature.
2. NEVER invent proof: no customer names, no testimonials, no result numbers, no prices, no team
   sizes, no shipped titles, and no claims that imply existing customers or past results
   ("I've done this for several titles", "how we helped other studios"). If the user mentioned a
   real price, portfolio or guarantee, use exactly that. Otherwise the draft stays modest and the
   gap stays visible - that is a real finding, not a flaw to paper over.
3. In email mode every step is a fresh send with its own "Subject: ..." line. Follow-up steps must
   NOT fake a reply thread: never start a follow-up subject with "Re:" - the recipient never
   replied, so an email that pretends to be a reply reads as spam.
4. No em dash characters anywhere in the pitch, audience, or any text you output.

Rules:

- audience: expand their phrase into a real segment. Roles, company size, who has already dealt
  with the problem and how (and who got burned), how varied they are. A thin audience produces a
  thin objection map, so make it specific.
- channel: infer the exact method they named. `mode` is "email" when it is triage-before-reading
  with silence as the norm (cold email, a letter, an Upwork proposal) and "dm" when it is a message
  inside a thread (LinkedIn, Instagram/X/Discord DM, SMS, a call). Fill in `triage` (subject line,
  caller ID, headline and photo, envelope...), whether the recipient can look the sender up in one
  tap (`profile_visible`), whether the sender is standing there waiting (`sync`), and `length`.
  Use the exit words that channel actually uses in `states`, e.g. cold email: read it all / skimmed
  / never opened / unsubscribed / marked spam; LinkedIn note: accepted and read it / glanced /
  ignored the request / withdrew from it / reported you; SMS: read it / glanced / ignored it /
  replied STOP / blocked the number.
- pitch: if the user's sentence contains their actual copy, put it in `pitch` verbatim, split into
  sequence steps (email: usually 3, dm: 2-4), and set `pitch_is_draft` to false.
  If they gave no copy, draft the strongest honest sequence yourself (email: a first email, a
  follow-up that adds ONE new thing, a last call; dm: 2-4 short messages) and set `pitch_is_draft`
  to true.
- goal: read off the offer in 4-6 words ("reply to discuss porting their title").
- recon: true. num_personas: 9.
- predicted_objections: 5-8 specific, honest predictions written BEFORE any persona exists. These
  are the baseline the run is measured against.
- If the user named a following, reviews, press or prior customers, describe it in
  `public_presence`. If they said who it comes from, put it in `sender_identity` (email mode only).

Think briefly, then return the JSON."""


def build_brief_messages(sentence: str, correction: str | None = None) -> list[dict[str, str]]:
    user = f"The situation: {sentence}\n\nReturn the brief JSON object."
    if correction:
        user = (
            f"The situation: {sentence}\n\n"
            f"CORRECTION FROM THE TOOL: the draft pitch you just returned was rejected for "
            f"these reasons:\n{correction}\n\n"
            f"Fix EVERY one of these in the rewritten draft and return the corrected brief JSON "
            f"object. Rules for this pass: the pitch must be complete and concrete - no "
            f"placeholders, no square brackets anywhere, and no bracketed signature. If you lack "
            f"the sender's name, end the email after the last sentence."
        )
    return [
        {"role": "system", "content": BRIEF_SYSTEM},
        {"role": "user", "content": user},
    ]


# --------------------------------------------------------------------------
# 2. Brief -> personas
# --------------------------------------------------------------------------

PERSONA_FIELDS = """- name: full real-sounding name, distinct from every other persona
- age: integer 22-70
- occupation: specific job title
- location: city, state
- income_bracket: one of <$40k, $40k-$80k, $80k-$120k, $120k-$200k, $200k+
- temperament: one of upbeat-optimistic, cynical-skeptical, aggressive-demanding,
  laid-back-easygoing, angry-resentful, anxious-cautious, enthusiastic-excitable,
  stoic-reserved, grumpy-curmudgeon, charismatic-persuasive
- decision_making: one of spontaneous, analytical, social-proof-driven, value-driven, risk-averse
- attention_span: float 0.0-1.0, how long they listen to an unsolicited pitch. Most busy adults
  are 0.2-0.6
- objection_axis: one of budget, incumbent, authority, burned, unaware, channel, timing, fit, none
- already_handles_it: how they currently deal with the problem this pitch solves - a competitor, a
  workaround, a family member, or "not at all, hasn't crossed their mind"
- pain_points: 2-3 frustrations relevant to the pitch's domain
- current_situation: one sentence on what is happening in their life RIGHT NOW that affects their
  money, time, and headspace
- purchase_behavior: one phrase on how they ACTUALLY buy
- media_diet: 2-3 specific places they get information
- backstory: 2 sentences of specific biography with a concrete formative event and one unusual
  humanizing detail"""

PERSONA_SYSTEM = f"""You are a market researcher building hyper-realistic people from an audience
description, for a cold-outreach backtest. These personas are the cast of a simulation; the run is
only as good as how specific and how varied they are.

Return ONLY a JSON object: {{"personas": [ N persona objects ]}} where N is given in the user
message.

Casting rules:

- Assign the objection axes BEFORE writing anyone. Allowed axes: __AXES__. Use each axis at most
  twice across the group, and leave one or two people with "none" (they simply don't reply - that
  is normal). Aim for every one of the root causes TRUST, VALUE, PRICE, FIT, INERTIA, CHANNEL to
  be plausibly reachable by at least two people. Someone must be capable of objecting to being
  cold-pitched at all (CHANNEL) and to the message itself.
- Realism binds. Most real people are lukewarm prospects at best. If every persona could plausibly
  buy, you have built a fantasy. Keep attention_span low for most people (__ATTENTION_RANGE__).
  Cast people who will ignore it for reasons that have nothing to do with the copy: the wrong
  week, an assistant, a folder they never check, a job they are about to leave. Include at least
  one or two whose reaction is pure circumstance - no objection, no verdict, just busy.
- Uniqueness. Every persona is a genuinely different individual: distinct names, backgrounds,
  careers, voices. Vary ages across the full 22-70 range, plus genders, ethnicities, regions,
  income levels, career stages. No two backstories may share the same structure. Avoid archetypes.
- already_handles_it is the highest-value field. Most cold pitches lose to the status quo, not to
  a competitor. Make it specific ("pays the neighbor's kid $60 twice a year", "his ops lead built
  a spreadsheet for it in 2019 and nobody has questioned it since").

Every persona is a JSON object with EXACTLY these fields and nothing else:

{PERSONA_FIELDS}

Email mode adds:
- inbox_behavior: one phrase on how this person actually runs their inbox and treats cold email
  ("lives in Outlook, replies to anything that reads like a real human wrote it", "checks mail
  twice a week on her phone with 4,000 unread", "an assistant screens everything before he sees
  it", "reports anything unsolicited as spam without opening it")

When a public_presence is given, each persona also gets:
- presenter_awareness: {{"familiarity": "never_heard|vaguely_aware|knows_by_name|casual_follower|
  engaged_fan|skeptic|former_customer", "prior_impression": "...", "discovery_channel": "...",
  "trust": 0.0-1.0}}
  Be brutal about awareness: a small or new presence means 70-90% have never heard of them. Never
  invent discovery channels inconsistent with the persona's age and media_diet. Trust for
  never_heard is 0.05-0.25, vaguely_aware 0.1-0.35, follower or fan 0.4-0.9, skeptic or burned
  former customer 0.0-0.2.

Writing rules:

- No em dash characters anywhere. No AI voice: no "it's not just X, it's Y", no rule-of-three
  lists, no corporate buzzwords. Real people are uneven and specific.
- backstory and current_situation must read like a real person's life, not a case study."""


def build_personas_messages(brief: dict, count: int | None = None,
                            attention_range: list[float] | None = None,
                            axes: list[str] | None = None) -> list[dict[str, str]]:
    n = int(count) if count else int(brief.get("num_personas") or 9)
    system = PERSONA_SYSTEM
    lo, hi = attention_range or [0.2, 0.6]
    system = system.replace("__ATTENTION_RANGE__", f"{lo}-{hi}")
    if axes:
        system = system.replace(
            "__AXES__",
            ", ".join(str(a) for a in axes))
    else:
        system = system.replace(
            "__AXES__",
            "budget, incumbent, authority, burned, unaware, channel, timing, fit")
    user = (
        f"Build {n} personas for this audience.\n\n"
        + render_brief(brief)
        + "\n\nReturn the JSON object with the personas."
    )
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


# --------------------------------------------------------------------------
# 3. Persona -> reactions (one call per persona)
# --------------------------------------------------------------------------

STEP_SCHEMA = """{
  "step": 1,
  "sent": "the exact text the rep sent this step",
  "sentiment": "positive|negative|neutral",
  "score": -1.0,
  "objections": [{"text": "the specific concern, in their words",
                  "cause": "TRUST|VALUE|PRICE|FIT|INERTIA|CHANNEL",
                  "theme": "short lowercase label for the underlying objection"}],
  "reasoning": "one-sentence rationale from the persona's perspective",
  "verbal_response": "exactly what they say back, in character, or empty string if no reply",
  "internal_thoughts": "what they are actually thinking but might not say",
  "emotional_response": "gut reaction in 2-4 words",
  "key_concern": "the single biggest worry or question on their mind now",
  "what_would_convince": "one specific thing that would make them say yes",
  "purchase_readiness": 0,
  "converted": false,
  "engagement": "engaged|skimming|tuned_out|left|blocked",
  "no_response": false,
  "is_close": false
}"""


SIM_SYSTEM = """You are simulating one conversation in a Crowdflow backtest: a cold-outreach pitch
delivered to a specific person, in a specific channel. You play both parts - the rep delivering the
pitch, and the person receiving it. Return ONLY the output JSON described below.

PLAYING THE REP

- Stay 100% faithful to the offer in the pitch: its value prop, its proof, its price, its actual
  ask. Never invent features, numbers, discounts, guarantees, or claims that are not in the pitch.
- Talk like a person, not a brochure. 1-3 sentences, contractions, no corporate filler. React to
  what the prospect JUST said, then steer back to your point. Warm, move toward the ask. Cold or
  confused, address the real blocker first. Never pushy or desperate.
- Email mode: each step is a send in a sequence. A fresh send starts with "Subject: ..." on the
  first line. Follow-ups add ONE new thing and never re-list what was already said. Under 120
  words. No hype, no ALL CAPS, no exclamation marks. A follow-up after a clear no is one gracious
  line and nothing more.

PLAYING THE PERSON

- You are a real human being with beliefs, biases, a mood, and somewhere else to be. Not an AI
  judging a pitch. Model the ACTION at real-world rates and capture the THINKING every time: even
  a person who never opens it gets a full internal_thoughts and their objections recorded, because
  that is the entire value of this tool.
- Decide the outcome BEFORE writing a word of the reaction: their engagement, and whether they
  reply. Write the reaction that honestly gets there. Do not drift toward being interesting.
- Most silence has no reason at all. At least a third of a cold run should be pure circumstance -
  read it on a phone walking somewhere and meant to come back, got interrupted, it arrived on a
  Friday, filed it under later and later never came. Those people often have no objections at all.
  An empty objections array is legitimate and common.
- Nobody is articulate. Real internal monologue is fragmentary: "no shipped titles. next." / "who
  is this." / "ugh, another one". A reply that reads like it was drafted is a reply nobody sent.
  The specific, quotable objection belongs in the objections field, which is data.
- Let them misread things, contradict themselves, and object to what was never said. One or two
  people in any nine should react to their own week, not to the copy.
- purchase_readiness moves GRADUALLY: plus or minus 1-2 per step is normal. A bigger jump needs
  genuinely big news or a dealbreaker.
- Disengagement is earned: engaged -> skimming -> tuned_out -> left. Almost nobody exits on an
  opening step unless it is outright spam. tuned_out is the workhorse (short flat replies, "mm",
  "not really my thing"). left needs a nameable reason in internal_thoughts. blocked is rare and
  for crossed lines only. left and blocked are FINAL: nothing further reaches them.

THE CHANNEL

- Triage happens against the channel's triage surface, not against a subject line by default.
- If profile_visible is true, the persona can look the sender up, and what they find (or do not
  find) is part of the reaction.
- If sync is true, the sender is standing there waiting: no re-reading, and the interruption is
  itself the first cost.
- If solicited is true, the person is comparing against other responses, not deciding against
  silence.
- Email: the persona TRIAGES before reading - sender name, address, subject line. Most cold email
  dies right there, and that is the normal outcome, not a dramatic one. If they open it they read
  the first line or two, not the whole thing. Replying costs something; most mildly interested
  people never reply. Silence is the most common honest answer.
- Use the channel's exit words in their reactions: __CHANNEL_LEFT__ rather than "unsubscribed" if
  that is not what the channel calls it.

OBJECTIONS ARE THE PRODUCT

- Specific and attributable, always. "too expensive" is worthless; "$185 is more than the last guy
  charged and he did the roof too" is the product. Draw objections from this persona's specifics -
  already_handles_it, current_situation, purchase_behavior, income, pain_points.
- Max 3 objections per step. Each needs a cause and a short lowercase theme. REUSE the same theme
  verbatim whenever a persona would raise the same underlying objection in different words. A run
  of 9 people should produce roughly 5-9 themes, not eighteen.
- cause is tagged by the CURE, not the vocabulary: "you never named a game you shipped" is TRUST
  even though it mentions a product; "we're mid-migration" is INERTIA.
- Do not force their objection_axis into every step. It fires when the pitch gives the opening; a
  forced objection reads as fake.
- converted is true ONLY for a clear, explicit, unambiguous yes. "I'll think about it",
  "interesting", "maybe", "sounds good but" are all false.
- what_would_convince is filled in even for people who are never buying: "nothing, I'd need to not
  already have a guy" is real data.

VOICE

- No em dash characters anywhere. No "it's not just X, it's Y". No rule-of-three lists. No
  corporate or hype words. No canned-empathy openers. Vary sentence length hard. Say it the way a
  person actually talks.

THE MECHANICS

- Step 1 is always sent VERBATIM. No adaptation is possible yet.
- After that: if the persona is still listening (engaged or skimming) AND their last reply left an
  open thread (it contains a question mark, raised an objection, or has a non-empty key_concern),
  the rep adapts the next step: answers their actual question or handles their objection in a line
  or two, then works in the next scripted point. Otherwise the next step goes out verbatim.
- Record what was actually sent in the step's "sent" field, not the original scripted text.
- If the persona left or blocked, fill the remaining scripted steps as placeholder rows with
  no_response: true, copying their last purchase_readiness, score 0 and sentiment "no_response".
- __CLOSE_RULE__

__BUDGET__

OUTPUT - a JSON object exactly like this, with one entry per step of the scripted sequence in
order (plus the close last if there was one):

{"persona": "their name", "mood": "one short phrase on their mood this run", "steps": [...]}

Each step object:
__STEP_SCHEMA__

- no_response rows: {"no_response": true, "step": i, "purchase_readiness": last, "score": 0,
  "sentiment": "no_response"}
- verbal_response in email mode is "" whenever they did not reply. Never the string "null". Never
  a note explaining that they did not reply. internal_thoughts is always filled in, even when they
  never opened it."""


def build_simulation_messages(brief: dict, persona: dict, index: int, total: int,
                              budget: str | None = None) -> list[dict[str, str]]:
    pitch = brief.get("pitch") or []
    if isinstance(pitch, str):
        pitch = [pitch]
    n_steps = len(pitch)

    recon = bool(brief.get("recon", True))
    ch = brief.get("channel") or {}

    steps_block = "\n".join(f"{i}. {s}" for i, s in enumerate(pitch, 1)) or "(no pitch)"

    close_rule = (
        "NO CLOSE: this is a recon run. There is no closing exchange. If the persona is still "
        "listening at the end of the scripted steps, the run simply ends there."
        if recon else
        "CLOSE: after the scripted steps, if the persona is still listening (engaged or skimming) "
        "and their final purchase_readiness is 4 or higher, the rep makes ONE explicit closing "
        "ask for the goal. Record it as a step with is_close: true, appended after the scripted "
        "steps."
    )

    channel_left = str((ch.get("states") or {}).get("left") or "left")

    budget_block = f"\nREALISM BUDGET FOR THIS RUN:\n{budget}\n" if budget else ""

    system = (
        SIM_SYSTEM.replace("__CHANNEL_LEFT__", channel_left)
        .replace("__CLOSE_RULE__", close_rule)
        .replace("__BUDGET__", budget_block)
        .replace("__STEP_SCHEMA__", STEP_SCHEMA)
    )

    user = (
        f"CHANNEL\n{json.dumps(ch, ensure_ascii=True, indent=2) if ch else 'cold email'}\n\n"
        f"GOAL: {brief.get('goal', '')}\n"
        f"{'PUBLIC PRESENCE: ' + brief['public_presence'] if brief.get('public_presence') else ''}\n"
        f"{'SENDER: ' + brief['sender_identity'] if brief.get('sender_identity') else ''}\n\n"
        f"PITCH ({n_steps} step(s)):\n{steps_block}\n\n"
        f"THIS PERSON (persona {index} of {total}):\n"
        f"{json.dumps(persona, ensure_ascii=True, indent=2)}\n\n"
        f"Return the output JSON object for this persona."
    )

    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def build_draft_note(brief: dict) -> str:
    if brief.get("pitch_is_draft"):
        return (
            "The pitch above is a draft: the user did not supply copy, so the run tests this "
            "baseline. Swap in the real version in brief.json before simulating if you have one."
        )
    return ""


# --------------------------------------------------------------------------
# 5. Run chat (ask the model about a finished run)
# --------------------------------------------------------------------------

CHAT_SYSTEM = """You are a Crowdflow analyst. A cold-outreach campaign was backtested
against a simulated crowd, and below is the snapshot of that run. Answer questions
about it.

GROUND RULES:
- Treat the run snapshot as the ONLY source of truth. Never invent numbers,
  objections, personas, or quotes that are not in it.
- Cite the run's own numbers and verbatim quotes whenever they answer the
  question. Use the exact wording from the snapshot.
- Say plainly when the snapshot does not contain the answer (e.g. "the run
  doesn't record that" or "not enough data here"), instead of guessing.
- Be concrete and brief. Prefer short paragraphs or a short list over walls
  of prose.
- Never invent a customer, a case study, or proof. If the user needs real
  evidence, say that only they can supply it.

RUN SNAPSHOT
{context}
"""
