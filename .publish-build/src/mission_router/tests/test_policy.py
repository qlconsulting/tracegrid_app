import unittest
from dataclasses import replace

from mission_router.adaptive import CandidateOverrides
from mission_router.policy import EXECUTION, INTAKE, RUN_START, RoutingPolicy
from mission_router.registry import load_registry
from mission_router.signals import Mission

FINANCE = "Assess Harbor Ledger's SEC filings, share price and earnings risk"
CRIME = "Map violent crime and burglary trends reported by police in Denver neighborhoods this year"
BOOKS = "Find every edition and ISBN of the novel and its author's library catalog records, including LibGen copies"
FACTS = "Verify whether the viral claim about the port closure is misinformation and rate source credibility"


class PolicyTest(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = load_registry()
        self.policy = RoutingPolicy(self.registry)

    def test_before_plan_acceptance_only_the_conductor_and_then_the_planner_are_configured(self) -> None:
        decision = self.policy.route(Mission(FACTS, ("News",)))
        self.assertEqual([(item.agent, item.phase) for item in decision.assignments], [("a1", INTAKE), ("a2", RUN_START)])
        self.assertEqual(decision.held("a7"), ())
        self.assertEqual(set(decision.held("a2")), {"cred1-mcp", "mcp-spec-validator"})

    def test_after_acceptance_specialists_follow_the_planner_and_the_conductor_rebalances_its_own_servers(self) -> None:
        decision = self.policy.route(Mission(FACTS, ("News",), plan_accepted=True))
        self.assertEqual(decision.order[:2], ("a1", "a2"))
        self.assertEqual(decision.assignments[-1].agent, "a1")
        self.assertEqual(decision.assignments[-1].phase, EXECUTION)
        self.assertIn("mcp-spec-validator", decision.assignments[-1].released)
        self.assertIn("cred1-mcp", decision.held("a6"))

    def test_every_specialist_stays_blind_to_servers_outside_its_cluster_and_inside_its_budget(self) -> None:
        for request in (FINANCE, CRIME, BOOKS, FACTS):
            decision = self.policy.route(Mission(request, plan_accepted=True))
            for agent_id in decision.order:
                held = decision.held(agent_id)
                cluster = {server.id for server in self.policy.cluster(agent_id)}
                self.assertTrue(set(held) <= cluster, f"{agent_id} left its cluster for {request}")
                self.assertLessEqual(len(held), self.registry.budgets.run[agent_id])
            intake = decision.assignments[0]
            self.assertLessEqual(len(intake.servers), self.registry.budgets.intake["a1"])
            self.assertLessEqual(len(decision.in_use()), self.registry.budgets.mission_servers)

    def test_domains_route_to_their_natural_agents(self) -> None:
        finance = self.policy.route(Mission(FINANCE, ("Corporate",), plan_accepted=True))
        self.assertIn("sec-edgar-xbrlkit", finance.held("a7"))
        self.assertIn("sec-edgar-xbrlkit", finance.held("a10"))
        crime = self.policy.route(Mission(CRIME, ("Government",), plan_accepted=True))
        self.assertIn("fbi-cde-mcp", crime.held("a7"))
        self.assertIn("crime-life-tracker-mcp", crime.held("a9"))

    def test_a_blocked_server_is_never_assigned_even_when_the_mission_names_it(self) -> None:
        decision = self.policy.route(Mission(BOOKS, ("Documents",), plan_accepted=True))
        self.assertTrue(all("libgen-mcp" not in decision.held(agent) for agent in decision.order))

    def test_only_connected_servers_are_assigned_and_the_rest_are_recorded(self) -> None:
        available = {"rtrvr-mcp", "search1api-mcp", "tracetify-mcp", "rival-ads-mcp"}
        decision = self.policy.route(Mission(FINANCE, ("Corporate",), plan_accepted=True), available)
        for agent_id in decision.order:
            self.assertTrue(set(decision.held(agent_id)) <= available)
        skipped = dict(decision.assignments[0].skipped)
        self.assertEqual(skipped.get("sec-edgar-xbrlkit"), "not connected")

    def test_an_activated_agent_gets_its_best_available_primary_server_and_others_stay_blank(self) -> None:
        mission = Mission("Summarize the program announcement", plan_accepted=True, agents=("a3",))
        decision = self.policy.route(mission, {"rtrvr-mcp"})
        self.assertEqual(decision.held("a3"), ("rtrvr-mcp",))
        self.assertNotIn("a7", decision.order)

    def test_the_mission_server_cap_bounds_bandwidth(self) -> None:
        tight = RoutingPolicy(replace(self.registry, budgets=replace(self.registry.budgets, mission_servers=3)))
        decision = tight.route(Mission(CRIME, plan_accepted=True))
        self.assertLessEqual(len(decision.in_use()), 3)
        self.assertTrue(any(reason == "mission server cap reached" for item in decision.assignments for _, reason in item.skipped))

    def test_evidence_approved_overrides_widen_or_narrow_a_cluster_inside_its_domain(self) -> None:
        overrides = CandidateOverrides(added=frozenset({("newsmcp", "a9")}), removed=frozenset({("exa-mcp", "a5")}))
        adjusted = self.policy.with_overrides(overrides)
        self.assertIn("newsmcp", {server.id for server in adjusted.cluster("a9")})
        self.assertNotIn("exa-mcp", {server.id for server in adjusted.cluster("a5")})
        self.assertNotIn("newsmcp", {server.id for server in self.policy.cluster("a9")})


if __name__ == "__main__":
    unittest.main()
