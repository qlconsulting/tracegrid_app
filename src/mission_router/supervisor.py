"""LangGraph supervisor for the Mission Conductor's dynamic tool routing.

The graph mirrors ``RoutingPolicy.route``::

    START -> adapt -> blank_slate -> conductor_intake -> planner_start
          -> (plan accepted?) specialists -> conductor_execution -> emit_config -> END
          -> (waiting for the owner)                               emit_config -> END

``adapt`` applies evidence-approved candidate adjustments when an outcome ledger is supplied. ``emit_config`` builds
the dynamic JSON block that ``injection.resolve_agent`` materializes per agent session. Owner plan acceptance happens
in the TraceGrid app; until then only the Conductor and the Planning Agent are configured.
"""
from __future__ import annotations

from typing import Any, Collection, TypedDict

from .adaptive import AdaptiveGuard, CandidateOverrides, OutcomeLedger
from .injection import build_config_block
from .policy import RoutingDecision, RoutingPolicy
from .signals import Mission


class RouterState(TypedDict, total=False):
    mission: Mission
    available: Collection[str] | None
    overrides: CandidateOverrides
    decision: RoutingDecision
    block: dict[str, Any]


def build_supervisor(policy: RoutingPolicy, ledger: OutcomeLedger | None = None, guard: AdaptiveGuard | None = None) -> Any:
    try:
        from langgraph.graph import END, START, StateGraph
    except ImportError as error:
        raise RuntimeError("Install src/mission_router/requirements.txt to build the LangGraph supervisor.") from error

    def scoped(state: RouterState) -> RoutingPolicy:
        return policy.with_overrides(state["overrides"]) if "overrides" in state else policy

    def adapt(state: RouterState) -> RouterState:
        if ledger is None or guard is None:
            return {}
        overrides = state.get("overrides", policy.overrides)
        return {"overrides": guard.apply(guard.propose(ledger, overrides), overrides)}

    def blank_slate(state: RouterState) -> RouterState:
        return {"decision": RoutingDecision(state["mission"])}

    def conductor_intake(state: RouterState) -> RouterState:
        return {"decision": scoped(state).conductor_intake(state["decision"], state.get("available"))}

    def planner_start(state: RouterState) -> RouterState:
        return {"decision": scoped(state).planner_start(state["decision"], state.get("available"))}

    def specialists(state: RouterState) -> RouterState:
        return {"decision": scoped(state).specialists(state["decision"], state.get("available"))}

    def conductor_execution(state: RouterState) -> RouterState:
        return {"decision": scoped(state).conductor_execution(state["decision"], state.get("available"))}

    def emit_config(state: RouterState) -> RouterState:
        return {"block": build_config_block(policy.registry, state["decision"])}

    def after_planner(state: RouterState) -> str:
        return "specialists" if state["mission"].plan_accepted else "emit_config"

    graph = StateGraph(RouterState)
    for name, node in (("adapt", adapt), ("blank_slate", blank_slate), ("conductor_intake", conductor_intake), ("planner_start", planner_start),
                       ("specialists", specialists), ("conductor_execution", conductor_execution), ("emit_config", emit_config)):
        graph.add_node(name, node)
    graph.add_edge(START, "adapt")
    graph.add_edge("adapt", "blank_slate")
    graph.add_edge("blank_slate", "conductor_intake")
    graph.add_edge("conductor_intake", "planner_start")
    graph.add_conditional_edges("planner_start", after_planner, {"specialists": "specialists", "emit_config": "emit_config"})
    graph.add_edge("specialists", "conductor_execution")
    graph.add_edge("conductor_execution", "emit_config")
    graph.add_edge("emit_config", END)
    return graph.compile()
