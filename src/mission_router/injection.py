"""Dynamic MCP configuration blocks with conditional environment injection.

The supervisor's structural routing decision (which agent holds which servers, in which phase) is the only thing that
decides which environment variables are ever read.

1. ``build_config_block(registry, decision)`` turns the decision into a JSON block. Each agent's ``mcpServers`` object
   lists only the servers the Mission Conductor assigned it. Credentials never appear in the block: every secret is a
   ``${VAR}`` placeholder, and each agent's ``env`` list names exactly the variables its own servers need. The block is
   safe to store in Teable or log.
2. ``resolve_agent(block, agent_id, environ)`` runs when one agent's session starts. It reads only the variables named
   in that agent's ``env`` list. A variable that belongs to another agent's server is never read, so a specialist's
   process never holds a credential for a server outside its cluster.
3. A catalog server keeps its reviewed endpoint and needs one of its credential variables, unless it is public (no
   credential at all) or its credential is optional (a free tier connects without it). A planned server connects
   only when an administrator sets ``<PREFIX>_URL`` (streamable HTTP, or SSE when ``<PREFIX>_TRANSPORT=sse``) or
   ``<PREFIX>_COMMAND`` (stdio, a JSON array). Optional ``<PREFIX>_TOKEN`` becomes a Bearer header and
   ``<PREFIX>_HEADERS`` adds a JSON object of headers.
4. A server whose required variables are missing is dropped from that agent's resolved config and reported as a gap.
   It is never swapped for another server, because substitution is a routing decision.
5. A stdio server receives an explicit environment: ``PATH`` plus the keys listed in ``<PREFIX>_ENV_KEYS``. It never
   inherits the parent process environment.
6. ``redact(resolved)`` returns the resolved connections with every injected value masked, for diagnostics.

A block for intake holds only the Conductor. A block after plan acceptance adds the Planning Agent first, then each
activated specialist, then the Conductor's execution set, in the order the Conductor decided.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Mapping

from .policy import RoutingDecision
from .registry import Registry, Server

PLACEHOLDER = re.compile(r"\$\{([A-Z0-9_]+)\}")
REDACTED = "***"


def _catalog_entry(server: Server) -> tuple[dict[str, Any], list[str]]:
    assert (server.auth or server.public) and server.endpoint and server.transport
    if not server.auth:
        return {"transport": server.transport, "url": server.endpoint, "allowedTools": list(server.allowed_tools)}, []
    placeholder = f"${{{server.auth.env[0]}}}"
    entry = {
        "transport": server.transport,
        "url": server.endpoint,
        "headers": {server.auth.header: f"{server.auth.prefix}{placeholder}"},
        "credentials": list(server.auth.env),
        "allowedTools": list(server.allowed_tools),
    }
    if server.auth.optional:
        entry["credentialOptional"] = True
    return entry, list(server.auth.env)


def _planned_entry(server: Server) -> tuple[dict[str, Any], list[str]]:
    prefix = server.env_prefix
    names = [f"{prefix}_{suffix}" for suffix in ("URL", "COMMAND", "TRANSPORT", "TOKEN", "HEADERS", "ENV_KEYS")]
    entry = {
        "transport": "auto",
        "url": f"${{{prefix}_URL}}",
        "command": f"${{{prefix}_COMMAND}}",
        "headers": {"Authorization": f"Bearer ${{{prefix}_TOKEN}}"},
        "requires": [f"{prefix}_URL|{prefix}_COMMAND"],
        "allowedTools": list(server.allowed_tools),
    }
    return entry, names


def build_config_block(registry: Registry, decision: RoutingDecision) -> dict[str, Any]:
    """The routing decision as a JSON-serializable block with placeholders only."""
    agents: dict[str, Any] = {}
    latest = decision.latest()
    for agent_id in decision.order:
        assignment = latest[agent_id]
        servers: dict[str, Any] = {}
        env: list[str] = []
        for server_id in assignment.server_ids:
            server = registry.server(server_id)
            entry, names = _catalog_entry(server) if server.status == "catalog" else _planned_entry(server)
            servers[server_id] = entry
            env.extend(name for name in names if name not in env)
        agents[agent_id] = {
            "phase": assignment.phase,
            "lane": registry.agent(agent_id).lane,
            "mcpServers": servers,
            "env": env,
            "released": list(assignment.released),
        }
    return {
        "version": registry.version,
        "rule": registry.rule,
        "mission": {
            "request": decision.mission.request,
            "focus": list(decision.mission.focus),
            "sources": list(decision.mission.sources),
            "planAccepted": decision.mission.plan_accepted,
        },
        "order": list(decision.order),
        "agents": agents,
    }


@dataclass
class ResolvedAgent:
    """One agent's connections, ready for an MCP client. ``connections`` uses the langchain-mcp-adapters shape."""

    agent: str
    phase: str
    connections: dict[str, dict[str, Any]] = field(default_factory=dict)
    allowed_tools: dict[str, tuple[str, ...]] = field(default_factory=dict)
    gaps: list[tuple[str, str]] = field(default_factory=list)
    injected: set[str] = field(default_factory=set)


class _ScopedEnvironment:
    """Reads only the allowed variable names. Every other lookup fails loudly, so a routing bug cannot leak secrets."""

    def __init__(self, environ: Mapping[str, str], allowed: list[str]) -> None:
        self._environ = environ
        self._allowed = set(allowed)

    def get(self, name: str) -> str | None:
        if name not in self._allowed:
            raise PermissionError(f"{name} is not assigned to this agent")
        value = self._environ.get(name)
        return value if value else None


def _headers(env: _ScopedEnvironment, prefix: str, resolved: ResolvedAgent) -> dict[str, str]:
    headers: dict[str, str] = {}
    token = env.get(f"{prefix}_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
        resolved.injected.add(token)
    extra = env.get(f"{prefix}_HEADERS")
    if extra:
        parsed = json.loads(extra)
        if not isinstance(parsed, dict) or not all(isinstance(key, str) and isinstance(value, str) for key, value in parsed.items()):
            raise ValueError(f"{prefix}_HEADERS must be a JSON object of strings")
        headers.update(parsed)
        resolved.injected.update(parsed.values())
    return headers


def _belongs_to_other_server(registry: Registry, server: Server, key: str) -> bool:
    for other in registry.servers:
        if other.id == server.id:
            continue
        if key.startswith(f"{other.env_prefix}_") or (other.auth and key in other.auth.env):
            return True
    return False


def resolve_agent(block: Mapping[str, Any], agent_id: str, environ: Mapping[str, str], registry: Registry) -> ResolvedAgent:
    """Materialize one agent's assigned servers at session start, reading only that agent's variables."""
    spec = block["agents"][agent_id]
    env = _ScopedEnvironment(environ, spec["env"])
    resolved = ResolvedAgent(agent=agent_id, phase=spec["phase"])
    for server_id, entry in spec["mcpServers"].items():
        server = registry.server(server_id)
        resolved.allowed_tools[server_id] = tuple(entry.get("allowedTools", ()))
        if server.status == "catalog":
            catalog: dict[str, Any] = {"transport": entry["transport"], "url": entry["url"]}
            if server.auth:
                credential = next((value for value in (env.get(name) for name in server.auth.env) if value), None)
                if credential:
                    resolved.injected.add(credential)
                    catalog["headers"] = {server.auth.header: f"{server.auth.prefix}{credential}"}
                elif not server.auth.optional:
                    resolved.gaps.append((server_id, f"missing credential: set {' or '.join(server.auth.env)}"))
                    continue
            resolved.connections[server_id] = catalog
            continue
        prefix = server.env_prefix
        url = env.get(f"{prefix}_URL")
        command = env.get(f"{prefix}_COMMAND")
        if url:
            transport = env.get(f"{prefix}_TRANSPORT") or "streamable_http"
            if transport not in ("streamable_http", "sse"):
                resolved.gaps.append((server_id, f"{prefix}_TRANSPORT must be streamable_http or sse"))
                continue
            connection: dict[str, Any] = {"transport": transport, "url": url}
            headers = _headers(env, prefix, resolved)
            if headers:
                connection["headers"] = headers
            resolved.connections[server_id] = connection
        elif command:
            argv = json.loads(command)
            if not isinstance(argv, list) or not argv or not all(isinstance(part, str) for part in argv):
                resolved.gaps.append((server_id, f"{prefix}_COMMAND must be a JSON array of strings"))
                continue
            forwarded = [key.strip() for key in (env.get(f"{prefix}_ENV_KEYS") or "").split(",") if key.strip()]
            foreign = [key for key in forwarded if _belongs_to_other_server(registry, server, key)]
            if foreign:
                resolved.gaps.append((server_id, f"{prefix}_ENV_KEYS names another server's variable: {', '.join(foreign)}"))
                continue
            child = {"PATH": environ.get("PATH", "/usr/bin:/bin")}
            for key in forwarded:
                value = environ.get(key)
                if value:
                    child[key] = value
                    resolved.injected.add(value)
            resolved.connections[server_id] = {"transport": "stdio", "command": argv[0], "args": argv[1:], "env": child}
        else:
            resolved.gaps.append((server_id, f"not configured: set {prefix}_URL or {prefix}_COMMAND"))
    return resolved


def redact(resolved: ResolvedAgent) -> dict[str, Any]:
    """The resolved connections with every injected value masked."""
    text = json.dumps(resolved.connections, sort_keys=True)
    for value in sorted(resolved.injected, key=len, reverse=True):
        text = text.replace(json.dumps(value)[1:-1], REDACTED)
    return {"agent": resolved.agent, "phase": resolved.phase, "connections": json.loads(text), "gaps": resolved.gaps}


def placeholders(block: Mapping[str, Any]) -> set[str]:
    """Every variable name a block refers to."""
    return set(PLACEHOLDER.findall(json.dumps(block)))
