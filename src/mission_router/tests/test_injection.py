import json
import unittest

from mission_router.injection import build_config_block, placeholders, redact, resolve_agent
from mission_router.policy import RoutingPolicy
from mission_router.registry import load_registry
from mission_router.signals import Mission

FINANCE = "Assess Harbor Ledger's SEC filings, share price and earnings risk"


class RecordingEnvironment(dict):
    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.read: set[str] = set()

    def get(self, key, default=None):
        self.read.add(key)
        return super().get(key, default)


class InjectionTest(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = load_registry()
        self.decision = RoutingPolicy(self.registry).route(Mission(FINANCE, ("Corporate",), plan_accepted=True))
        self.block = build_config_block(self.registry, self.decision)

    def test_the_block_holds_placeholders_only_and_each_agent_lists_its_own_variables(self) -> None:
        text = json.dumps(self.block)
        self.assertNotIn("secret-value", text)
        self.assertEqual(self.block["order"][:2], ["a1", "a2"])
        a7 = self.block["agents"]["a7"]
        self.assertEqual(set(a7["mcpServers"]), set(self.decision.held("a7")))
        for server_id in a7["mcpServers"]:
            prefix = self.registry.server(server_id).env_prefix
            self.assertIn(f"{prefix}_URL", a7["env"])
        for agent_id, spec in self.block["agents"].items():
            owned = set()
            for server_id in spec["mcpServers"]:
                server = self.registry.server(server_id)
                owned |= {name for name in spec["env"] if name.startswith(f"{server.env_prefix}_") or (server.auth and name in server.auth.env)}
            self.assertEqual(owned, set(spec["env"]), f"{agent_id} lists a variable that none of its servers use")
        self.assertTrue(placeholders(self.block) <= {name for spec in self.block["agents"].values() for name in spec["env"]})

    def test_resolution_reads_only_the_agents_own_variables_and_reports_unconfigured_servers(self) -> None:
        environ = RecordingEnvironment({
            "MCP_XBRLKIT_URL": "https://xbrl.example.org/mcp", "MCP_XBRLKIT_TOKEN": "secret-value",
            "MCP_APIFY_BUSINESS_URL": "https://apify.example.org/mcp", "RTRVR_API_KEY": "other-agent-secret",
        })
        resolved = resolve_agent(self.block, "a7", environ, self.registry)
        self.assertTrue(environ.read <= set(self.block["agents"]["a7"]["env"]))
        self.assertEqual(resolved.connections["sec-edgar-xbrlkit"], {"transport": "streamable_http", "url": "https://xbrl.example.org/mcp", "headers": {"Authorization": "Bearer secret-value"}})
        self.assertIn("mcprice-mcp", dict(resolved.gaps))
        self.assertNotIn("mcprice-mcp", resolved.connections)
        preview = json.dumps(redact(resolved))
        self.assertNotIn("secret-value", preview)
        self.assertIn("***", preview)

    def test_a_stdio_server_gets_only_path_and_its_forwarded_keys_and_cannot_borrow_another_servers_secret(self) -> None:
        block = {"agents": {"a7": {"phase": "execution", "env": ["MCP_MCPRICE_URL", "MCP_MCPRICE_COMMAND", "MCP_MCPRICE_TRANSPORT", "MCP_MCPRICE_TOKEN", "MCP_MCPRICE_HEADERS", "MCP_MCPRICE_ENV_KEYS"],
                                   "mcpServers": {"mcprice-mcp": {"transport": "auto", "allowedTools": []}}}}}
        environ = {"MCP_MCPRICE_COMMAND": '["npx", "mcprice-server"]', "MCP_MCPRICE_ENV_KEYS": "PRICE_REGION", "PRICE_REGION": "us", "PATH": "/usr/bin", "HOME": "/home/app"}
        resolved = resolve_agent(block, "a7", environ, self.registry)
        self.assertEqual(resolved.connections["mcprice-mcp"], {"transport": "stdio", "command": "npx", "args": ["mcprice-server"], "env": {"PATH": "/usr/bin", "PRICE_REGION": "us"}})
        environ["MCP_MCPRICE_ENV_KEYS"] = "RTRVR_API_KEY"
        borrowed = resolve_agent(block, "a7", environ, self.registry)
        self.assertEqual(borrowed.connections, {})
        self.assertIn("another server's variable", dict(borrowed.gaps)["mcprice-mcp"])

    def test_a_catalog_server_keeps_its_reviewed_endpoint_and_needs_its_credential(self) -> None:
        decision = RoutingPolicy(self.registry).route(Mission("Search the web for the report", agents=("a3",), plan_accepted=True), {"rtrvr-mcp"})
        block = build_config_block(self.registry, decision)
        missing = resolve_agent(block, "a3", {}, self.registry)
        self.assertEqual(missing.gaps, [("rtrvr-mcp", "missing credential: set RTRVR_API_KEY")])
        resolved = resolve_agent(block, "a3", {"RTRVR_API_KEY": "key"}, self.registry)
        self.assertEqual(resolved.connections["rtrvr-mcp"]["url"], "https://mcp.rtrvr.ai/")


if __name__ == "__main__":
    unittest.main()
