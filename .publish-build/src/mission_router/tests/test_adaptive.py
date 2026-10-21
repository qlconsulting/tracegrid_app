import unittest

from mission_router.adaptive import AdaptiveGuard, OutcomeLedger, wilson
from mission_router.registry import load_registry


def record(ledger: OutcomeLedger, server: str, agent: str, successes: int, failures: int, cost: float) -> None:
    for _ in range(successes):
        ledger.record(server, agent, True, cost)
    for _ in range(failures):
        ledger.record(server, agent, False, cost)


class AdaptiveTest(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = load_registry()
        self.guard = AdaptiveGuard(self.registry, min_trials=20)

    def test_the_wilson_interval_brackets_the_observed_rate(self) -> None:
        low, high = wilson(18, 20)
        self.assertLess(low, 0.9)
        self.assertGreater(high, 0.9)
        self.assertEqual(wilson(0, 0), (0.0, 1.0))

    def test_an_agent_is_added_only_when_success_and_efficiency_both_improve(self) -> None:
        ledger = OutcomeLedger()
        record(ledger, "worldmonitor", "a9", 10, 20, 1.0)
        record(ledger, "newsmcp", "a9", 29, 1, 1.0)
        [adjustment] = self.guard.propose(ledger)
        self.assertEqual((adjustment.server, adjustment.agent, adjustment.action), ("newsmcp", "a9", "add"))
        self.assertEqual(adjustment.to_tool_access(self.registry), {"scope": "newsmcp", "agentId": "a9", "enabled": True})
        costly = OutcomeLedger()
        record(costly, "worldmonitor", "a9", 10, 20, 1.0)
        record(costly, "newsmcp", "a9", 29, 1, 50.0)
        self.assertEqual(self.guard.propose(costly), [])

    def test_too_few_trials_change_nothing(self) -> None:
        ledger = OutcomeLedger()
        record(ledger, "worldmonitor", "a9", 10, 20, 1.0)
        record(ledger, "newsmcp", "a9", 10, 0, 1.0)
        self.assertEqual(self.guard.propose(ledger), [])

    def test_an_adjustment_never_leaves_the_domain_or_touches_a_blocked_server_or_the_conductor(self) -> None:
        ledger = OutcomeLedger()
        record(ledger, "exa-mcp", "a12", 1, 29, 1.0)
        record(ledger, "sec-edgar-xbrlkit", "a12", 30, 0, 1.0)
        record(ledger, "libgen-mcp", "a8", 30, 0, 1.0)
        record(ledger, "notte-mcp", "a8", 1, 29, 1.0)
        record(ledger, "exa-mcp", "a1", 30, 0, 1.0)
        self.assertEqual(self.guard.propose(ledger), [])

    def test_a_listed_agent_is_removed_when_it_does_measurably_worse_and_costs_more(self) -> None:
        ledger = OutcomeLedger()
        record(ledger, "rtrvr-mcp", "a3", 27, 3, 1.0)
        record(ledger, "exa-mcp", "a3", 5, 25, 3.0)
        [adjustment] = self.guard.propose(ledger)
        self.assertEqual((adjustment.server, adjustment.agent, adjustment.action), ("exa-mcp", "a3", "remove"))
        overrides = self.guard.apply([adjustment])
        self.assertIn(("exa-mcp", "a3"), overrides.removed)


if __name__ == "__main__":
    unittest.main()
