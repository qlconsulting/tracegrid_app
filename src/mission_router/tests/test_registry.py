import json
import tempfile
import unittest
from pathlib import Path

from mission_router.registry import DEFAULT_PATH, RegistryError, load_registry


class RegistryTest(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = load_registry()

    def test_the_shared_registry_loads_with_every_server_domain_and_agent(self) -> None:
        self.assertEqual(len(self.registry.servers), 76)
        self.assertEqual(len(self.registry.domains), 12)
        self.assertEqual([agent.id for agent in self.registry.agents], [f"a{index}" for index in range(1, 13)])
        self.assertEqual(sum(server.status == "catalog" for server in self.registry.servers), 47)
        self.assertEqual(sorted(server.id for server in self.registry.servers if server.public), ["fbi-cde-mcp", "fbi-crime-mcp", "openlibrary-metadata-mcp", "pubmed-mcp", "valueaddvc-mcp", "worldbank-data360-mcp"])
        self.assertEqual(sorted(server.id for server in self.registry.servers if server.auth and server.auth.optional), ["exa-mcp", "newsmcp", "parallel-search-mcp"])
        self.assertEqual([server.id for server in self.registry.servers if server.status == "blocked"], ["libgen-mcp"])

    def test_specialists_see_only_their_cluster_and_the_conductor_sees_every_assignable_server(self) -> None:
        conductor = {server.id for server in self.registry.cluster("a1")}
        self.assertEqual(len(conductor), 75)
        self.assertNotIn("libgen-mcp", conductor)
        research = {server.id for server in self.registry.cluster("a7")}
        self.assertIn("sec-edgar-xbrlkit", research)
        self.assertIn("rtrvr-mcp", research, "Record research uses the general web collectors for vague inputs")
        self.assertNotIn("crawlbase-mcp", research)
        self.assertNotIn("cred1-mcp", research)
        validation = {server.id for server in self.registry.cluster("a6")}
        self.assertIn("rtrvr-mcp", validation, "Validation inherits every server the collector can use")
        self.assertEqual({server.id for server in self.registry.cluster("a2")}, {"cred1-mcp", "mcp-spec-validator"})

    def test_a_broken_registry_is_rejected_with_every_problem_listed(self) -> None:
        data = json.loads(Path(DEFAULT_PATH).read_text(encoding="utf-8"))
        data["servers"][0]["agents"] = ["a1"]
        data["servers"][1]["domain"] = "nowhere"
        data["servers"][2]["endpoint"] = "https://example.invalid/mcp"
        data["servers"][3]["agents"] = ["a12"]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump(data, handle)
        with self.assertRaises(RegistryError) as raised:
            load_registry(handle.name)
        message = str(raised.exception)
        self.assertIn("world-intel-mcp must list known agents other than the conductor", message)
        self.assertIn("govinfo-mcp names unknown domain nowhere", message)
        self.assertIn("census-mcp is not in the TraceGrid catalog", message)
        self.assertIn("exa-mcp reaches a12 outside open-web-intelligence", message)

    def test_catalog_access_is_either_a_credential_or_public_and_planned_servers_are_neither(self) -> None:
        data = json.loads(Path(DEFAULT_PATH).read_text(encoding="utf-8"))
        servers = {server["id"]: server for server in data["servers"]}
        del servers["perplexity-mcp"]["auth"]
        servers["pubmed-mcp"]["auth"] = {"header": "Authorization", "prefix": "Bearer ", "env": ["NCBI_API_KEY"]}
        servers["census-mcp"]["public"] = True
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump(data, handle)
        with self.assertRaises(RegistryError) as raised:
            load_registry(handle.name)
        message = str(raised.exception)
        self.assertIn("perplexity-mcp is a catalog server without an endpoint, transport, provider id and auth or public access", message)
        self.assertIn("pubmed-mcp cannot be public and require a credential", message)
        self.assertIn("census-mcp is not in the TraceGrid catalog", message)


if __name__ == "__main__":
    unittest.main()
