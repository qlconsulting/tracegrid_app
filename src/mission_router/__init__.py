"""TraceGrid Mission Conductor dynamic MCP routing.

Every agent starts each mission with no MCP servers. The Mission Conductor assigns itself servers as intake begins,
then assigns the Planning Agent first and each other agent after plan acceptance, only from that agent's cluster in
the shared registry (``lib/tracegrid/mcp-registry.json``). The routing core uses only the standard library; the
LangGraph, CrewAI, and MCP adapters import their libraries when used.

Modules:
    registry    load and validate the shared registry
    signals     token-free mission relevance by domain
    policy      the Conductor's structural routing decisions
    adaptive    evidence-gated candidate adjustments
    injection   dynamic JSON configuration blocks with conditional environment injection
    servers     MCP server initialization for langchain-mcp-adapters and crewai-tools
    supervisor  the LangGraph supervisor graph
    crew        CrewAI definitions for TraceGrid's agents
"""
from .adaptive import AdaptiveGuard, Adjustment, CandidateOverrides, OutcomeLedger
from .injection import build_config_block, redact, resolve_agent
from .policy import EXECUTION, INTAKE, RUN_START, Assignment, RoutingDecision, RoutingPolicy
from .registry import Registry, RegistryError, load_registry
from .signals import Mission

__all__ = [
    "AdaptiveGuard", "Adjustment", "Assignment", "CandidateOverrides", "EXECUTION", "INTAKE", "Mission", "OutcomeLedger",
    "RUN_START", "Registry", "RegistryError", "RoutingDecision", "RoutingPolicy", "build_config_block", "load_registry",
    "redact", "resolve_agent",
]
