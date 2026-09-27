"""Token-free mission signals: which domains a mission touches, read from its words, collection focus and sources.

Routing decisions use these scores so the Mission Conductor can assign servers without spending model tokens on
every server description. Only the servers it assigns are ever described to a model.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .registry import Registry, Server

WORD = re.compile(r"[\w'-]+", re.UNICODE)
SATURATION = 3


@dataclass(frozen=True)
class Mission:
    """What the router needs to know about a mission.

    ``agents`` lists the agents the accepted plan activates. When it is empty, every specialist is considered and only
    those with a relevant server in their cluster receive one.
    """

    request: str
    focus: tuple[str, ...] = ()
    sources: tuple[str, ...] = ()
    plan_accepted: bool = False
    agents: tuple[str, ...] = ()


@dataclass(frozen=True)
class Text:
    lowered: str
    tokens: frozenset[str]

    @classmethod
    def of(cls, value: str) -> "Text":
        lowered = value.lower()
        return cls(lowered, frozenset(WORD.findall(lowered)))


def matches(signal: str, text: Text) -> bool:
    """Phrases match as written. Short signals match whole words (or a plural) so "sec" never matches "second";
    longer signals match word stems, so "sanction" matches "sanctions"."""
    if " " in signal or "-" in signal:
        return signal in text.lowered
    if len(signal) <= 4:
        return signal in text.tokens or f"{signal}s" in text.tokens
    return any(token.startswith(signal) for token in text.tokens)


def domain_scores(registry: Registry, mission: Mission) -> dict[str, float]:
    """Relevance of each domain from 0 to 1. Three distinct signal hits saturate a domain; a matching collection focus
    or source category adds a quarter each."""
    text = Text.of(mission.request)
    scores: dict[str, float] = {}
    for domain in registry.domains:
        hits = sum(1 for signal in domain.signals if matches(signal, text))
        score = min(1.0, hits / SATURATION)
        if set(mission.focus) & set(domain.focus):
            score += 0.25
        if set(mission.sources) & set(domain.sources):
            score += 0.25
        scores[domain.id] = round(min(score, 1.0), 4)
    return scores


def keyword_hit(server: Server, mission: Mission) -> bool:
    text = Text.of(mission.request)
    return any(matches(keyword, text) for keyword in server.keywords)
