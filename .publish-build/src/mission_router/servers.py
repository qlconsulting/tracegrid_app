"""MCP server initialization for one agent's resolved assignment.

LangGraph agents load tools through langchain-mcp-adapters; CrewAI agents through crewai-tools. Both receive only the
servers the Mission Conductor assigned. A grant interceptor refuses any call to another server as a second check, and
each server's reviewed tool allowlist is applied before a tool reaches the agent.
"""
from __future__ import annotations

from typing import Any, Awaitable, Callable

from .injection import ResolvedAgent

HTTP_KEYS = ("transport", "url", "headers")
STDIO_KEYS = ("transport", "command", "args", "env")
CREWAI_TRANSPORTS = {"streamable_http": "streamable-http", "sse": "sse"}


def langchain_connections(resolved: ResolvedAgent) -> dict[str, dict[str, Any]]:
    """Connections in the shape ``MultiServerMCPClient`` accepts. Transport names already match that library."""
    connections: dict[str, dict[str, Any]] = {}
    for server_id, connection in resolved.connections.items():
        keys = STDIO_KEYS if connection["transport"] == "stdio" else HTTP_KEYS
        connections[server_id] = {key: connection[key] for key in keys if key in connection}
    return connections


def crewai_server_params(resolved: ResolvedAgent) -> dict[str, Any]:
    """Parameters for ``crewai_tools.MCPServerAdapter``: ``StdioServerParameters`` for stdio, a dict for HTTP."""
    params: dict[str, Any] = {}
    for server_id, connection in resolved.connections.items():
        if connection["transport"] == "stdio":
            from mcp import StdioServerParameters

            params[server_id] = StdioServerParameters(command=connection["command"], args=list(connection["args"]), env=dict(connection["env"]))
        else:
            params[server_id] = {"url": connection["url"], "transport": CREWAI_TRANSPORTS[connection["transport"]], "headers": dict(connection.get("headers", {}))}
    return params


class GrantInterceptor:
    """Refuses a tool call to any server outside the agent's assignment."""

    def __init__(self, agent_id: str, servers: set[str]) -> None:
        self.agent_id = agent_id
        self.servers = frozenset(servers)

    async def __call__(self, request: Any, handler: Callable[[Any], Awaitable[Any]]) -> Any:
        if request.server_name not in self.servers:
            raise PermissionError(f"{self.agent_id} is not assigned {request.server_name}")
        return await handler(request)


def allowed(resolved: ResolvedAgent, server_id: str, tool_name: str) -> bool:
    names = resolved.allowed_tools.get(server_id, ())
    return not names or tool_name in names


async def load_langchain_tools(resolved: ResolvedAgent) -> tuple[Any, list[Any]]:
    """Open only the assigned servers and return ``(client, tools)``. Tool names carry their server as a prefix."""
    from langchain_mcp_adapters.client import MultiServerMCPClient

    client = MultiServerMCPClient(
        langchain_connections(resolved),
        tool_name_prefix=True,
        tool_interceptors=[GrantInterceptor(resolved.agent, set(resolved.connections))],
    )
    tools: list[Any] = []
    for server_id in resolved.connections:
        for tool in await client.get_tools(server_name=server_id):
            if allowed(resolved, server_id, tool.name.removeprefix(f"{server_id}_")):
                tools.append(tool)
    return client, tools
