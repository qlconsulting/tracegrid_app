"""The Mission Conductor's structural routing decisions.

Every agent starts each mission with a blank slate. The Conductor then decides in a fixed order:

1. Intake: it assigns itself the servers the mission needs, from every assignable server.
2. Run start: it assigns the Planning Agent first, from the Planning Agent's cluster.
3. After the owner accepts the plan: it assigns each specialist the plan activates, from that specialist's cluster only.
4. Execution: it keeps, releases, or adds its own servers.

Per-agent budgets and a mission-wide server cap keep context and connection bandwidth bounded. Agents only ever load
the servers they hold, so an unassigned server's tools never reach a prompt.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Collection

from .adaptive import CandidateOverrides
from .registry import Registry, Server
from .signals import Mission, domain_scores, keyword_hit

INTAKE = "intake"
RUN_START = "run-start"
EXECUTION = "execution"


@dataclass(frozen=True)
class Choice:
    server: str
    score: float
    reason: str


@dataclass(frozen=True)
class Assignment:
    agent: str
    phase: str
    servers: tuple[Choice, ...] = ()
    skipped: tuple[tuple[str, str], ...] = ()
    released: tuple[str, ...] = ()

    @property
    def server_ids(self) -> tuple[str, ...]:
        return tuple(choice.server for choice in self.servers)


@dataclass(frozen=True)
class RoutingDecision:
    """Every assignment the Conductor made, in the order it made them."""

    mission: Mission
    assignments: tuple[Assignment, ...] = ()

    def add(self, assignment: Assignment) -> "RoutingDecision":
        return replace(self, assignments=(*self.assignments, assignment))

    def held(self, agent_id: str) -> tuple[str, ...]:
        """Servers the agent holds after its latest assignment. An agent that was never assigned holds nothing."""
        for assignment in reversed(self.assignments):
            if assignment.agent == agent_id:
                return assignment.server_ids
        return ()

    @property
    def order(self) -> tuple[str, ...]:
        seen: list[str] = []
        for assignment in self.assignments:
            if assignment.agent not in seen:
                seen.append(assignment.agent)
        return tuple(seen)

    def in_use(self, except_agent: str | None = None) -> frozenset[str]:
        return frozenset(server for agent in self.order if agent != except_agent for server in self.held(agent))

    def latest(self) -> dict[str, Assignment]:
        latest: dict[str, Assignment] = {}
        for assignment in self.assignments:
            latest[assignment.agent] = assignment
        return latest


class RoutingPolicy:
    def __init__(self, registry: Registry, overrides: CandidateOverrides | None = None) -> None:
        self.registry = registry
        self.overrides = overrides or CandidateOverrides()

    def with_overrides(self, overrides: CandidateOverrides) -> "RoutingPolicy":
        return RoutingPolicy(self.registry, overrides)

    def cluster(self, agent_id: str) -> tuple[Server, ...]:
        """The agent's cluster after evidence-approved adjustments. A specialist never sees a server outside it."""
        if agent_id == self.registry.conductor:
            return self.registry.cluster(agent_id)
        visible = []
        for server in self.registry.servers:
            if not server.assignable:
                continue
            listed = agent_id in self.registry.candidates(server)
            key = (server.id, agent_id)
            if (listed and key not in self.overrides.removed) or (not listed and key in self.overrides.added):
                visible.append(server)
        return tuple(visible)

    def relevance(self, server: Server, scores: dict[str, float], mission: Mission) -> float:
        """How well the mission matches the server's subject. A server that declares keywords and matches none gets
        half its domain score; a keyword match qualifies a server on its own."""
        domain = scores.get(server.domain, 0.0)
        if not server.keywords:
            return domain
        return round(domain + 0.3, 4) if keyword_hit(server, mission) else round(domain / 2, 4)

    def score(self, agent_id: str, server: Server, scores: dict[str, float], mission: Mission, phase: str) -> float:
        """Ranking score for this agent's task, or zero when the server is not relevant enough to assign. The Conductor
        always qualifies for its intake servers so it can read and check the request."""
        relevance = self.relevance(server, scores, mission)
        intake = phase == INTAKE and server.intake
        if relevance < self.registry.budgets.min_relevance and not intake:
            return 0.0
        value = max(relevance, self.registry.budgets.min_relevance)
        value += (0.1 if agent_id in self.registry.domain(server.domain).primary_agents else 0.0) + (0.15 if intake else 0.0)
        value += {"keyless": 0.05, "credits": -0.05}.get(server.cost or "", 0.0)
        return round(value, 4)

    def _reason(self, agent_id: str, server: Server, scores: dict[str, float], mission: Mission, phase: str) -> str:
        domain = self.registry.domain(server.domain)
        parts = [f"{domain.name} {scores.get(server.domain, 0.0):.2f}"]
        if keyword_hit(server, mission):
            parts.append("names this server's subject")
        if agent_id in domain.primary_agents:
            parts.append("primary agent for the domain")
        if phase == INTAKE and server.intake:
            parts.append("supports intake review")
        return "; ".join(parts)

    def _choose(self, decision: RoutingDecision, agent_id: str, phase: str, budget: int,
                available: Collection[str] | None, guarantee: bool = False) -> Assignment:
        mission = decision.mission
        scores = domain_scores(self.registry, mission)
        in_use = decision.in_use(except_agent=agent_id)
        cluster = self.cluster(agent_id)
        ranked = sorted(((self.score(agent_id, server, scores, mission, phase), index, server) for index, server in enumerate(cluster)),
                        key=lambda item: (-item[0], item[1]))
        chosen: list[Choice] = []
        skipped: list[tuple[str, str]] = []

        def admit(server: Server, score: float, reason: str) -> bool:
            if available is not None and server.id not in available:
                skipped.append((server.id, "not connected"))
                return False
            mission_servers = in_use | {choice.server for choice in chosen}
            if server.id not in mission_servers and len(mission_servers) >= self.registry.budgets.mission_servers:
                skipped.append((server.id, "mission server cap reached"))
                return False
            chosen.append(Choice(server.id, score, reason))
            return True

        for score, _, server in ranked:
            if score <= 0:
                break
            if len(chosen) >= budget:
                skipped.append((server.id, "agent budget reached"))
                continue
            admit(server, score, self._reason(agent_id, server, scores, mission, phase))
        if guarantee and not chosen:
            primary = [server for server in cluster if agent_id in self.registry.domain(server.domain).primary_agents]
            for server in primary:
                if admit(server, 0.0, "activated by the plan; best available server in its primary domain"):
                    break
        return Assignment(agent_id, phase, tuple(chosen), tuple(skipped))

    def conductor_intake(self, decision: RoutingDecision, available: Collection[str] | None = None) -> RoutingDecision:
        conductor = self.registry.conductor
        return decision.add(self._choose(decision, conductor, INTAKE, self.registry.budgets.intake[conductor], available))

    def planner_start(self, decision: RoutingDecision, available: Collection[str] | None = None) -> RoutingDecision:
        planner = self.registry.planner
        return decision.add(self._choose(decision, planner, RUN_START, self.registry.budgets.run[planner], available))

    def specialists(self, decision: RoutingDecision, available: Collection[str] | None = None) -> RoutingDecision:
        mission = decision.mission
        if not mission.plan_accepted:
            return decision
        for agent in self.registry.agents:
            if agent.id in (self.registry.conductor, self.registry.planner):
                continue
            activated = agent.id in mission.agents
            if mission.agents and not activated:
                continue
            assignment = self._choose(decision, agent.id, EXECUTION, self.registry.budgets.run[agent.id], available, guarantee=activated)
            if assignment.servers or activated:
                decision = decision.add(assignment)
        return decision

    def conductor_execution(self, decision: RoutingDecision, available: Collection[str] | None = None) -> RoutingDecision:
        conductor = self.registry.conductor
        before = decision.held(conductor)
        assignment = self._choose(decision, conductor, EXECUTION, self.registry.budgets.run[conductor], available)
        released = tuple(server for server in before if server not in assignment.server_ids)
        return decision.add(replace(assignment, released=released))

    def route(self, mission: Mission, available: Collection[str] | None = None) -> RoutingDecision:
        """The full sequence for one mission. ``available`` lists connected server ids; ``None`` plans as if every
        assignable server were connected."""
        decision = self.conductor_intake(RoutingDecision(mission), available)
        decision = self.planner_start(decision, available)
        if mission.plan_accepted:
            decision = self.specialists(decision, available)
            decision = self.conductor_execution(decision, available)
        return decision
