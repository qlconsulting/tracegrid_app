"""Adapter checks. Tests that need LangGraph, langchain-mcp-adapters, CrewAI, or mcp skip when they are not installed."""
import asyncio
import importlib.util
import unittest
from types import SimpleNamespace

from mission_router.injection import ResolvedAgent, build_config_block
from mission_router.policy import RoutingPolicy
from mission_router.registry import load_registry
from mission_router.servers import GrantInterceptor, crewai_server_params, langchain_connections
from mission_router.signals import Mission

HAS = {name: importlib.util.find_spec(name) is not None for name in ("langgraph", "langchain_mcp_adapters", "crewai", "crewai_tools", "mcp")}


def resolved() -> ResolvedAgent:
    agent = ResolvedAgent(agent="a7", phase="execution")
    agent.connections = {
        "sec-edgar-xbrlkit": {"transport": "streamable_http", "url": "https://xbrl.example.org/mcp", "headers": {"Authorization": "Bearer token"}},
        "mcprice-mcp": {"transport": "stdio", "command": "npx", "args": ["mcprice-server"], "env": {"PATH": "/usr/bin"}},
    }
    return agent


class AdapterTest(unittest.TestCase):
    def test_langchain_connections_keep_only_each_transports_keys(self) -> None:
        connections = langchain_connections(resolved())
        self.assertEqual(connections["sec-edgar-xbrlkit"], {"transport": "streamable_http", "url": "https://xbrl.example.org/mcp", "headers": {"Authorization": "Bearer token"}})
        self.assertEqual(connections["mcprice-mcp"], {"transport": "stdio", "command": "npx", "args": ["mcprice-server"], "env": {"PATH": "/usr/bin"}})

    def test_the_grant_interceptor_refuses_servers_outside_the_assignment(self) -> None:
        interceptor = GrantInterceptor("a7", {"sec-edgar-xbrlkit"})

        async def handler(request):
            return "called"

        self.assertEqual(asyncio.run(interceptor(SimpleNamespace(server_name="sec-edgar-xbrlkit"), handler)), "called")
        with self.assertRaises(PermissionError):
            asyncio.run(interceptor(SimpleNamespace(server_name="rtrvr-mcp"), handler))

    @unittest.skipUnless(HAS["langchain_mcp_adapters"], "langchain-mcp-adapters is not installed")
    def test_multi_server_client_accepts_the_connections(self) -> None:
        from langchain_mcp_adapters.client import MultiServerMCPClient

        client = MultiServerMCPClient(langchain_connections(resolved()), tool_name_prefix=True, tool_interceptors=[GrantInterceptor("a7", {"sec-edgar-xbrlkit", "mcprice-mcp"})])
        self.assertEqual(set(client.connections), {"sec-edgar-xbrlkit", "mcprice-mcp"})

    @unittest.skipUnless(HAS["mcp"], "mcp is not installed")
    def test_crewai_parameters_use_its_transport_names_and_stdio_parameters(self) -> None:
        from mcp import StdioServerParameters

        params = crewai_server_params(resolved())
        self.assertEqual(params["sec-edgar-xbrlkit"], {"url": "https://xbrl.example.org/mcp", "transport": "streamable-http", "headers": {"Authorization": "Bearer token"}})
        self.assertIsInstance(params["mcprice-mcp"], StdioServerParameters)
        self.assertEqual(params["mcprice-mcp"].env, {"PATH": "/usr/bin"})

    @unittest.skipUnless(HAS["langgraph"], "langgraph is not installed")
    def test_the_supervisor_graph_matches_the_policy_and_waits_for_plan_acceptance(self) -> None:
        from mission_router.supervisor import build_supervisor

        registry = load_registry()
        policy = RoutingPolicy(registry)
        graph = build_supervisor(policy)
        for accepted in (False, True):
            mission = Mission("Assess Harbor Ledger's SEC filings, share price and earnings risk", ("Corporate",), plan_accepted=accepted)
            state = graph.invoke({"mission": mission, "available": None})
            self.assertEqual(state["decision"], policy.route(mission))
            self.assertEqual(state["block"], build_config_block(registry, policy.route(mission)))
        self.assertEqual(graph.invoke({"mission": Mission("Verify the claim", plan_accepted=False)})["block"]["order"], ["a1", "a2"])

    @unittest.skipUnless(HAS["crewai"], "crewai is not installed")
    def test_crew_agents_are_the_existing_agents_with_only_their_tools(self) -> None:
        from mission_router.crew import crew_agents

        registry = load_registry()
        agents = crew_agents(registry, {"a1": [], "a7": []}, llm="openai/gpt-4o-mini")
        self.assertEqual(agents["a7"].role, "Entity and record research")
        self.assertTrue(agents["a1"].allow_delegation)
        self.assertFalse(agents["a7"].allow_delegation)
        self.assertEqual(agents["a7"].tools, [])


if __name__ == "__main__":
    unittest.main()
