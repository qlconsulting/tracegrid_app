"""Command line for previewing routing decisions.

    python -m mission_router route --request "Assess Harbor Ledger's SEC filings" --focus Corporate --accept-plan
    python -m mission_router route --request "..." --available rtrvr-mcp,search1api-mcp --json
    python -m mission_router map
    python -m mission_router check
"""
from __future__ import annotations

import argparse
import json
import sys

from .injection import build_config_block
from .policy import RoutingPolicy
from .registry import RegistryError, load_registry
from .signals import Mission


def _available(value: str | None) -> set[str] | None:
    if value in (None, "all"):
        return None
    if value == "none":
        return set()
    return {item.strip() for item in value.split(",") if item.strip()}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="mission_router", description="Mission Conductor dynamic MCP routing.")
    parser.add_argument("--registry", help="Path to mcp-registry.json. Defaults to TRACEGRID_MCP_REGISTRY or the app's copy.")
    commands = parser.add_subparsers(dest="command", required=True)
    route = commands.add_parser("route", help="Show the Conductor's assignments for a mission.")
    route.add_argument("--request", required=True)
    route.add_argument("--focus", action="append", default=[])
    route.add_argument("--source", action="append", default=[])
    route.add_argument("--accept-plan", action="store_true", help="Route specialists as if the owner accepted the plan.")
    route.add_argument("--agents", default="", help="Comma-separated agents the accepted plan activates.")
    route.add_argument("--available", default="all", help="all, none, or comma-separated connected server ids.")
    route.add_argument("--json", action="store_true", help="Print the dynamic configuration block.")
    commands.add_parser("map", help="Print every domain, its servers, and their candidate agents.")
    commands.add_parser("check", help="Validate the registry.")
    args = parser.parse_args(argv)

    try:
        registry = load_registry(args.registry)
    except RegistryError as error:
        print(error, file=sys.stderr)
        return 1
    if args.command == "check":
        print(f"Registry v{registry.version}: {len(registry.servers)} servers, {len(registry.domains)} domains, {len(registry.agents)} agents.")
        return 0
    if args.command == "map":
        for domain in registry.domains:
            print(f"\n{domain.name}  primary {', '.join(domain.primary_agents)}; eligible {', '.join(domain.eligible_agents)}")
            for server in registry.servers:
                if server.domain == domain.id:
                    note = f"  [{server.status}]" if server.status != "catalog" else ""
                    print(f"  {server.id:<30} {', '.join(sorted(registry.candidates(server))):<22} {server.name}{note}")
        return 0

    mission = Mission(args.request, tuple(args.focus), tuple(args.source), args.accept_plan, tuple(item.strip() for item in args.agents.split(",") if item.strip()))
    decision = RoutingPolicy(registry).route(mission, _available(args.available))
    if args.json:
        print(json.dumps(build_config_block(registry, decision), indent=2))
        return 0
    for assignment in decision.assignments:
        lane = registry.agent(assignment.agent).lane
        servers = ", ".join(f"{choice.server} ({choice.score:.2f})" for choice in assignment.servers) or "no server"
        print(f"{assignment.agent:<4} {lane:<28} {assignment.phase:<10} {servers}")
        if assignment.released:
            print(f"     released: {', '.join(assignment.released)}")
    if not mission.plan_accepted:
        print("Specialists stay blank until the owner accepts the plan.")
    return 0
