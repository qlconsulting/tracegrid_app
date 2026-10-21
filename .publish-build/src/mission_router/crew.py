"""CrewAI definitions for TraceGrid's twelve agents, each holding only the MCP servers the Mission Conductor assigned.

The agents are the existing TraceGrid agents from the registry. Nothing here adds, renames, or widens an agent: role
is the lane, the backstory is the agent's standing summary, and the tools come only from its resolved assignment.
Only the Mission Conductor may delegate.
"""
from __future__ import annotations

from contextlib import ExitStack, contextmanager
from typing import Any, Iterator, Mapping

from .injection import ResolvedAgent
from .registry import Registry
from .servers import crewai_server_params


@contextmanager
def crew_toolkits(resolved: Mapping[str, ResolvedAgent]) -> Iterator[dict[str, list[Any]]]:
    """Open each agent's assigned servers for the length of the block. An agent with no assignment gets no tools."""
    from crewai_tools import MCPServerAdapter

    with ExitStack() as stack:
        toolkits: dict[str, list[Any]] = {}
        for agent_id, assignment in resolved.items():
            tools: list[Any] = []
            for server_id, params in crewai_server_params(assignment).items():
                tools.extend(stack.enter_context(MCPServerAdapter(params, *assignment.allowed_tools.get(server_id, ()))))
            toolkits[agent_id] = tools
        yield toolkits


def goal(registry: Registry, agent_id: str) -> str:
    if agent_id == registry.conductor:
        return "Decide the final plan and give every agent, including yourself, only the MCP servers its task needs."
    if agent_id == registry.planner:
        return "Draft the mission plan with the servers the Mission Conductor assigned you."
    return f"Complete the {registry.agent(agent_id).lane.lower()} task the Mission Conductor assigns, inside your standing contract."


def crew_agents(registry: Registry, toolkits: Mapping[str, list[Any]], llm: Any = None) -> dict[str, Any]:
    """One CrewAI agent per TraceGrid agent that the Conductor configured for this phase."""
    from crewai import Agent

    agents: dict[str, Any] = {}
    for agent_id, tools in toolkits.items():
        agent = registry.agent(agent_id)
        agents[agent_id] = Agent(role=agent.lane, goal=goal(registry, agent_id), backstory=agent.summary, tools=list(tools),
                                 allow_delegation=agent_id == registry.conductor, llm=llm, verbose=False)
    return agents
