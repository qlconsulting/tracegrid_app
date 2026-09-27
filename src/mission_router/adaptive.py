"""Evidence-gated adjustment of candidate lists from mission runtime results.

The Mission Conductor may add an agent to a server's candidates, or remove one, only when recorded outcomes show the
change raises the agent's success rate and its efficiency (successes per unit of cost, such as tokens or seconds).

- An addition needs the lower Wilson bound of the trial success rate to beat the agent's baseline, and efficiency at
  least as good as the baseline.
- A removal needs the upper bound to fall below the baseline, and efficiency below it.
- Both need ``min_trials`` outcomes on each side.
- An adjustment never leaves the server's domain: the agent must be in the domain's eligible agents.
- A blocked server is never adjusted, and neither is the Conductor, which may already assign itself any server.

Trial outcomes come from replays and controlled trials that the Conductor runs, never from giving a specialist a
tool outside its domain in a live mission. ``Adjustment.to_tool_access`` produces the administrator row the TraceGrid
app applies, so every accepted change stays auditable.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .registry import Registry


@dataclass
class Stats:
    trials: int = 0
    successes: int = 0
    cost: float = 0.0

    @property
    def rate(self) -> float:
        return self.successes / self.trials if self.trials else 0.0

    @property
    def efficiency(self) -> float:
        return self.successes / self.cost if self.cost > 0 else 0.0

    def merge(self, other: "Stats") -> "Stats":
        return Stats(self.trials + other.trials, self.successes + other.successes, self.cost + other.cost)


def wilson(successes: int, trials: int, z: float = 1.96) -> tuple[float, float]:
    """Wilson score interval for a success rate. Stable for small samples and rates near 0 or 1."""
    if trials == 0:
        return 0.0, 1.0
    rate = successes / trials
    denominator = 1 + z * z / trials
    center = (rate + z * z / (2 * trials)) / denominator
    spread = z * math.sqrt(rate * (1 - rate) / trials + z * z / (4 * trials * trials)) / denominator
    return max(0.0, center - spread), min(1.0, center + spread)


class OutcomeLedger:
    """Outcomes of tool use per server and agent."""

    def __init__(self) -> None:
        self._stats: dict[tuple[str, str], Stats] = {}

    def record(self, server: str, agent: str, success: bool, cost: float = 1.0) -> None:
        stats = self._stats.setdefault((server, agent), Stats())
        stats.trials += 1
        stats.successes += int(success)
        stats.cost += max(cost, 0.0)

    def stats(self, server: str, agent: str) -> Stats:
        return self._stats.get((server, agent), Stats())

    def pairs(self) -> list[tuple[str, str]]:
        return sorted(self._stats)

    def baseline(self, agent: str, servers: set[str]) -> Stats:
        total = Stats()
        for (server, owner), stats in self._stats.items():
            if owner == agent and server in servers:
                total = total.merge(stats)
        return total


@dataclass(frozen=True)
class CandidateOverrides:
    """Accepted adjustments as (server id, agent id) pairs."""

    added: frozenset[tuple[str, str]] = field(default_factory=frozenset)
    removed: frozenset[tuple[str, str]] = field(default_factory=frozenset)


@dataclass(frozen=True)
class Adjustment:
    server: str
    agent: str
    action: str
    trials: int
    success_rate: float
    baseline_rate: float
    efficiency: float
    baseline_efficiency: float

    def to_tool_access(self, registry: Registry) -> dict[str, object]:
        """The administrator row the TraceGrid app stores under ``toolAccess``."""
        server = registry.server(self.server)
        return {"scope": server.provider_id or server.id, "agentId": self.agent, "enabled": self.action == "add"}


class AdaptiveGuard:
    def __init__(self, registry: Registry, min_trials: int = 20, z: float = 1.96) -> None:
        self.registry = registry
        self.min_trials = min_trials
        self.z = z

    def _current(self, server_id: str, agent: str, overrides: CandidateOverrides) -> bool:
        listed = agent in self.registry.candidates(self.registry.server(server_id))
        key = (server_id, agent)
        return (listed and key not in overrides.removed) or (not listed and key in overrides.added)

    def propose(self, ledger: OutcomeLedger, overrides: CandidateOverrides | None = None) -> list[Adjustment]:
        overrides = overrides or CandidateOverrides()
        proposals: list[Adjustment] = []
        for server_id, agent in ledger.pairs():
            try:
                server = self.registry.server(server_id)
            except KeyError:
                continue
            if not server.assignable or agent == self.registry.conductor:
                continue
            if agent not in self.registry.domain(server.domain).eligible_agents:
                continue
            trial = ledger.stats(server_id, agent)
            if trial.trials < self.min_trials:
                continue
            current = self._current(server_id, agent, overrides)
            peers = {other.id for other in self.registry.servers if other.id != server_id and other.assignable and self._current(other.id, agent, overrides)}
            baseline = ledger.baseline(agent, peers)
            if baseline.trials < self.min_trials:
                continue
            low, high = wilson(trial.successes, trial.trials, self.z)
            evidence = dict(trials=trial.trials, success_rate=round(trial.rate, 4), baseline_rate=round(baseline.rate, 4),
                            efficiency=round(trial.efficiency, 6), baseline_efficiency=round(baseline.efficiency, 6))
            if not current and low > baseline.rate and trial.efficiency >= baseline.efficiency:
                proposals.append(Adjustment(server_id, agent, "add", **evidence))
            elif current and high < baseline.rate and trial.efficiency < baseline.efficiency:
                proposals.append(Adjustment(server_id, agent, "remove", **evidence))
        return proposals

    def apply(self, adjustments: list[Adjustment], overrides: CandidateOverrides | None = None) -> CandidateOverrides:
        overrides = overrides or CandidateOverrides()
        added, removed = set(overrides.added), set(overrides.removed)
        for adjustment in adjustments:
            key = (adjustment.server, adjustment.agent)
            if adjustment.action == "add":
                added.add(key)
                removed.discard(key)
            else:
                removed.add(key)
                added.discard(key)
        return CandidateOverrides(frozenset(added), frozenset(removed))
