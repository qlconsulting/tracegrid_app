"""Loader for the MCP server registry that the TraceGrid app and this router share.

The registry lives at ``lib/tracegrid/mcp-registry.json``. The app enforces it through the command tool authority and
the Mission Tool Map; this package reads the same file so both sides route identical servers to identical agents.
Set ``TRACEGRID_MCP_REGISTRY`` to load a copy from another path, for example when this package runs as a sidecar.
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Any, Mapping

REGISTRY_ENV = "TRACEGRID_MCP_REGISTRY"
DEFAULT_PATH = Path(__file__).resolve().parents[2] / "lib" / "tracegrid" / "mcp-registry.json"
STATUSES = ("catalog", "planned", "blocked")
TRANSPORTS = ("streamable_http", "sse", "stdio")
ENV_PREFIX = re.compile(r"^MCP_[A-Z0-9_]+$")


class RegistryError(ValueError):
    """The registry breaks a rule the router depends on. The message lists every problem found."""


@dataclass(frozen=True)
class Agent:
    id: str
    lane: str
    role: str
    summary: str


@dataclass(frozen=True)
class Domain:
    id: str
    name: str
    primary_agents: tuple[str, ...]
    eligible_agents: tuple[str, ...]
    focus: tuple[str, ...]
    sources: tuple[str, ...]
    signals: tuple[str, ...]


@dataclass(frozen=True)
class Auth:
    header: str
    prefix: str
    env: tuple[str, ...]
    oauth: bool = False
    # A free tier accepts the server without the credential; the credential only raises its limits.
    optional: bool = False


@dataclass(frozen=True)
class Server:
    id: str
    name: str
    domain: str
    agents: tuple[str, ...]
    status: str
    summary: str
    env_prefix: str
    provider_id: str | None = None
    endpoint: str | None = None
    transport: str | None = None
    auth: Auth | None = None
    public: bool = False
    allowed_tools: tuple[str, ...] = ()
    identifier: str | None = None
    homepage: str | None = None
    intake: bool = False
    keywords: tuple[str, ...] = ()
    cost: str | None = None
    blocked_reason: str | None = None

    @property
    def assignable(self) -> bool:
        return self.status != "blocked"


@dataclass(frozen=True)
class Budgets:
    intake: Mapping[str, int]
    run: Mapping[str, int]
    mission_servers: int
    min_relevance: float


@dataclass(frozen=True)
class Registry:
    version: int
    rule: str
    conductor: str
    planner: str
    inheritance: Mapping[str, str]
    budgets: Budgets
    agents: tuple[Agent, ...]
    domains: tuple[Domain, ...]
    servers: tuple[Server, ...]

    def server(self, server_id: str) -> Server:
        for server in self.servers:
            if server.id == server_id:
                return server
        raise KeyError(server_id)

    def domain(self, domain_id: str) -> Domain:
        for domain in self.domains:
            if domain.id == domain_id:
                return domain
        raise KeyError(domain_id)

    def agent(self, agent_id: str) -> Agent:
        for agent in self.agents:
            if agent.id == agent_id:
                return agent
        raise KeyError(agent_id)

    def candidates(self, server: Server) -> frozenset[str]:
        """Agents that may be assigned the server: its own listing plus agents that inherit from a listed agent.

        The Mission Conductor is never listed. It may assign itself any assignable server.
        """
        agents = set(server.agents)
        for heir, source in self.inheritance.items():
            if source in agents:
                agents.add(heir)
        return frozenset(agents)

    def cluster(self, agent_id: str) -> tuple[Server, ...]:
        """Servers an agent can see. Every specialist is blind to servers outside its cluster."""
        if agent_id == self.conductor:
            return tuple(server for server in self.servers if server.assignable)
        return tuple(server for server in self.servers if server.assignable and agent_id in self.candidates(server))


def load_registry(path: str | os.PathLike[str] | None = None) -> Registry:
    """Read and validate the registry. Raises RegistryError listing every problem, so a broken file never routes."""
    source = Path(path or os.environ.get(REGISTRY_ENV) or DEFAULT_PATH)
    with source.open(encoding="utf-8") as handle:
        data = json.load(handle)
    registry = _parse(data)
    problems = validate(registry)
    if problems:
        raise RegistryError(f"{source} is invalid:\n- " + "\n- ".join(problems))
    return registry


def _parse(data: Mapping[str, Any]) -> Registry:
    budgets = data["budgets"]
    return Registry(
        version=int(data["version"]),
        rule=str(data["rule"]),
        conductor=str(data["conductor"]),
        planner=str(data["planner"]),
        inheritance=MappingProxyType(dict(data.get("inheritance", {}))),
        budgets=Budgets(
            intake=MappingProxyType({key: int(value) for key, value in budgets["intake"].items()}),
            run=MappingProxyType({key: int(value) for key, value in budgets["run"].items()}),
            mission_servers=int(budgets["missionServers"]),
            min_relevance=float(budgets["minRelevance"]),
        ),
        agents=tuple(Agent(item["id"], item["lane"], item["role"], item["summary"]) for item in data["agents"]),
        domains=tuple(
            Domain(
                id=item["id"],
                name=item["name"],
                primary_agents=tuple(item["primaryAgents"]),
                eligible_agents=tuple(item["eligibleAgents"]),
                focus=tuple(item.get("focus", ())),
                sources=tuple(item.get("sources", ())),
                signals=tuple(signal.lower() for signal in item.get("signals", ())),
            )
            for item in data["domains"]
        ),
        servers=tuple(_server(item) for item in data["servers"]),
    )


def _server(item: Mapping[str, Any]) -> Server:
    auth = item.get("auth")
    return Server(
        id=item["id"],
        name=item["name"],
        domain=item["domain"],
        agents=tuple(item["agents"]),
        status=item["status"],
        summary=item["summary"],
        env_prefix=item["envPrefix"],
        provider_id=item.get("providerId"),
        endpoint=item.get("endpoint"),
        transport=item.get("transport"),
        auth=Auth(auth["header"], auth["prefix"], tuple(auth["env"]), bool(auth.get("oauth", False)), bool(auth.get("optional", False))) if auth else None,
        public=bool(item.get("public", False)),
        allowed_tools=tuple(item.get("allowedTools", ())),
        identifier=item.get("identifier"),
        homepage=item.get("homepage"),
        intake=bool(item.get("intake", False)),
        keywords=tuple(keyword.lower() for keyword in item.get("keywords", ())),
        cost=item.get("cost"),
        blocked_reason=item.get("blockedReason"),
    )


def validate(registry: Registry) -> list[str]:
    """Every rule the router relies on. An empty list means the registry is safe to route."""
    problems: list[str] = []
    agent_ids = {agent.id for agent in registry.agents}
    domain_ids = {domain.id for domain in registry.domains}
    if len(agent_ids) != len(registry.agents):
        problems.append("agent ids repeat")
    if registry.conductor not in agent_ids or registry.planner not in agent_ids:
        problems.append("the conductor and planner must be registered agents")
    for heir, source in registry.inheritance.items():
        if heir not in agent_ids or source not in agent_ids:
            problems.append(f"inheritance {heir} <- {source} names an unknown agent")
    for agent_id in agent_ids:
        if registry.budgets.run.get(agent_id, 0) <= 0:
            problems.append(f"{agent_id} has no run budget")
    if set(registry.budgets.intake) != {registry.conductor}:
        problems.append("only the conductor assigns itself during intake")
    for domain in registry.domains:
        if not set(domain.primary_agents) <= set(domain.eligible_agents):
            problems.append(f"{domain.id} has a primary agent that is not eligible")
        if not set(domain.eligible_agents) <= agent_ids - {registry.conductor}:
            problems.append(f"{domain.id} lists an unknown agent or the conductor")
    seen_ids: set[str] = set()
    seen_prefixes: set[str] = set()
    for server in registry.servers:
        label = server.id
        if server.id in seen_ids:
            problems.append(f"{label} repeats")
        seen_ids.add(server.id)
        if server.env_prefix in seen_prefixes or not ENV_PREFIX.match(server.env_prefix):
            problems.append(f"{label} needs a unique MCP_ environment prefix")
        seen_prefixes.add(server.env_prefix)
        if server.status not in STATUSES:
            problems.append(f"{label} has unknown status {server.status}")
        if server.domain not in domain_ids:
            problems.append(f"{label} names unknown domain {server.domain}")
            continue
        if not server.agents or registry.conductor in server.agents or not set(server.agents) <= agent_ids:
            problems.append(f"{label} must list known agents other than the conductor")
        eligible = set(registry.domain(server.domain).eligible_agents)
        outside = sorted(registry.candidates(server) - eligible)
        if outside:
            problems.append(f"{label} reaches {', '.join(outside)} outside {server.domain}")
        if server.status == "catalog":
            if not (server.endpoint and server.transport in TRANSPORTS and (server.auth or server.public) and server.provider_id):
                problems.append(f"{label} is a catalog server without an endpoint, transport, provider id and auth or public access")
            if server.auth and server.public:
                problems.append(f"{label} cannot be public and require a credential")
        elif server.endpoint or server.provider_id or server.public:
            problems.append(f"{label} is not in the TraceGrid catalog, so it cannot carry an endpoint, provider id or public access")
        if server.status == "blocked" and not server.blocked_reason:
            problems.append(f"{label} is blocked without a reason")
    for domain in registry.domains:
        if not any(server.domain == domain.id for server in registry.servers):
            problems.append(f"{domain.id} has no server")
    return problems
