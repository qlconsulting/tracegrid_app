import json
import tempfile
from pathlib import Path
import unittest

from scripts.aggregate import (
    aggregate_run,
    check_saturation,
    compute_verdict,
    extract_themes,
    load_reactions,
)


ROOT = Path(__file__).resolve().parents[1]


class LoadReactionsTests(unittest.TestCase):
    def test_loads_validated_jsonl_fixture(self) -> None:
        reactions = load_reactions(ROOT / "assets" / "fixture" / "reactions.jsonl")

        self.assertEqual(len(reactions), 3)
        self.assertEqual(reactions[0]["objection_ids"], ["proof_gap"])
        self.assertEqual(reactions[2]["objections"], ["Price feels high"])


class ExtractThemesTests(unittest.TestCase):
    def test_groups_themes_by_explicit_id_and_evidence_status(self) -> None:
        reactions = [
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for proof",
                "reasoning": "missing evidence",
                "evidence_level": "evidence-grounded",
                "trigger": "headline proof gap",
                "objections": ["Needs proof"],
                "objection_ids": ["proof_gap"],
            },
            {
                "persona_id": "founder-2",
                "outcome": "hesitate",
                "behavior": "waits",
                "reasoning": "still needs support",
                "evidence_level": "evidence-grounded",
                "trigger": "claim without case study",
                "objections": ["Needs more proof"],
                "objection_ids": ["proof_gap"],
            },
            {
                "persona_id": "founder-3",
                "outcome": "buy",
                "behavior": "likes it",
                "reasoning": "price is a mild friction",
                "evidence_level": "assumption-grounded",
                "trigger": "pricing block",
                "objections": ["Price feels high"],
            },
            {
                "persona_id": "founder-4",
                "outcome": "buy",
                "behavior": "would still consider it",
                "reasoning": "the proof concern is hypothetical",
                "evidence_level": "assumption-grounded",
                "trigger": "promise feels ambitious",
                "objections": ["needs proof"],
            },
        ]

        themes = extract_themes(reactions)
        keyed = {(theme["theme_id"], theme["grounding"]): theme for theme in themes}

        self.assertEqual(
            sorted(keyed),
            [
                ("needs_proof", "assumption-grounded"),
                ("price_feels_high", "assumption-grounded"),
                ("proof_gap", "evidence-grounded"),
            ],
        )
        self.assertEqual(keyed[("proof_gap", "evidence-grounded")]["severity"], "KILLER")
        self.assertEqual(keyed[("proof_gap", "evidence-grounded")]["mentions"], 2)
        self.assertEqual(keyed[("proof_gap", "evidence-grounded")]["outcomes"]["reject"], 1)
        self.assertEqual(keyed[("proof_gap", "evidence-grounded")]["outcomes"]["hesitate"], 1)
        self.assertEqual(keyed[("price_feels_high", "assumption-grounded")]["severity"], "GRUMBLE")
        self.assertEqual(keyed[("needs_proof", "assumption-grounded")]["severity"], "GRUMBLE")

    def test_ignores_non_list_objection_ids_and_falls_back_to_text_normalization(self) -> None:
        reactions = [
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for proof",
                "reasoning": "missing evidence",
                "evidence_level": "evidence-grounded",
                "trigger": "headline proof gap",
                "objections": ["Needs proof"],
                "objection_ids": "proof_gap",
            }
        ]

        themes = extract_themes(reactions)

        self.assertEqual(themes[0]["theme_id"], "needs_proof")

    def test_scores_not_now_as_drag_instead_of_killer(self) -> None:
        reactions = [
            {
                "persona_id": "founder-1",
                "outcome": "not now",
                "behavior": "delays decision",
                "reasoning": "the value might be there later",
                "evidence_level": "evidence-grounded",
                "trigger": "launch asset text",
                "objections": ["Price feels high"],
            }
        ]

        themes = extract_themes(reactions)

        self.assertEqual(themes[0]["severity"], "DRAG")


class SaturationTests(unittest.TestCase):
    def test_flags_incomplete_when_last_window_introduces_new_theme(self) -> None:
        reactions = [
            self._reaction("founder-1", "reject", ["Needs proof"], objection_ids=["proof_gap"]),
            self._reaction("founder-2", "hesitate", ["Price feels high"]),
            self._reaction("founder-3", "buy", ["Needs proof"], objection_ids=["proof_gap"]),
            self._reaction("founder-4", "buy", ["Price feels high"]),
        ]

        saturation = check_saturation(reactions)

        self.assertFalse(saturation["complete"])
        self.assertEqual(saturation["new_theme_ids"], ["price_feels_high"])

    def test_marks_complete_when_last_window_only_repeats_known_themes(self) -> None:
        reactions = [
            self._reaction("founder-1", "reject", ["Needs proof"], objection_ids=["proof_gap"]),
            self._reaction("founder-2", "hesitate", ["Price feels high"]),
            self._reaction("founder-3", "buy", ["Needs proof"], objection_ids=["proof_gap"]),
            self._reaction("founder-4", "buy", ["Price feels high"]),
            self._reaction("founder-5", "buy", ["Needs proof"], objection_ids=["proof_gap"]),
        ]

        saturation = check_saturation(reactions)

        self.assertTrue(saturation["complete"])
        self.assertEqual(saturation["new_theme_ids"], [])

    def test_treats_new_grounding_for_same_theme_id_as_unsaturated(self) -> None:
        reactions = [
            self._reaction("founder-1", "buy", ["Needs proof"], evidence_level="assumption-grounded", objection_ids=["proof_gap"]),
            self._reaction("founder-2", "buy", ["Price feels high"], evidence_level="assumption-grounded"),
            self._reaction("founder-3", "buy", ["Price feels high"], evidence_level="assumption-grounded"),
            self._reaction("founder-4", "reject", ["Needs proof"], evidence_level="evidence-grounded", objection_ids=["proof_gap"]),
            self._reaction("founder-5", "buy", ["Price feels high"], evidence_level="assumption-grounded"),
        ]

        saturation = check_saturation(reactions)

        self.assertFalse(saturation["complete"])
        self.assertEqual(saturation["new_theme_ids"], ["proof_gap"])

    @staticmethod
    def _reaction(
        persona_id: str,
        outcome: str,
        objections: list[str],
        evidence_level: str = "evidence-grounded",
        objection_ids: list[str] | None = None,
    ) -> dict:
        reaction = {
            "persona_id": persona_id,
            "outcome": outcome,
            "behavior": "responds",
            "reasoning": "has a reaction",
            "evidence_level": evidence_level,
            "trigger": "launch asset text",
            "objections": objections,
        }
        if objection_ids is not None:
            reaction["objection_ids"] = objection_ids
        return reaction


class ComputeVerdictTests(unittest.TestCase):
    def test_returns_stop_for_grounded_killer_theme_once_saturation_is_complete(self) -> None:
        verdict = compute_verdict(
            themes=[
                {
                    "theme_id": "proof_gap",
                    "grounding": "evidence-grounded",
                    "severity": "KILLER",
                    "mentions": 2,
                    "outcomes": {"reject": 1, "hesitate": 1},
                }
            ],
            saturation={"complete": True, "new_theme_ids": [], "window": 3},
            evidence_status="evidence-grounded",
        )

        self.assertEqual(verdict["verdict"], "STOP")
        self.assertEqual(verdict["warnings"], [])

    def test_returns_rerun_for_thin_evidence_or_incomplete_saturation(self) -> None:
        verdict = compute_verdict(
            themes=[
                {
                    "theme_id": "price_feels_high",
                    "grounding": "assumption-grounded",
                    "severity": "DRAG",
                    "mentions": 2,
                    "outcomes": {"hesitate": 2},
                }
            ],
            saturation={"complete": False, "new_theme_ids": ["price_feels_high"], "window": 3},
            evidence_status="assumption-grounded",
        )

        self.assertEqual(verdict["verdict"], "RERUN")
        self.assertEqual(
            verdict["warnings"],
            [
                "Evidence is thin; this run is assumption-grounded.",
                "Saturation is incomplete; the final 3 reactions introduced new themes.",
            ],
        )

    def test_warns_when_all_themes_resolve_implausibly_optimistically(self) -> None:
        verdict = compute_verdict(
            themes=[
                {
                    "theme_id": "price_feels_high",
                    "grounding": "evidence-grounded",
                    "severity": "GRUMBLE",
                    "mentions": 3,
                    "outcomes": {"buy": 3},
                }
            ],
            saturation={"complete": True, "new_theme_ids": [], "window": 3},
            evidence_status="evidence-grounded",
        )

        self.assertEqual(verdict["verdict"], "RERUN")
        self.assertIn("Reaction outcomes look implausibly optimistic for a kill test.", verdict["warnings"])


class AggregateRunTests(unittest.TestCase):
    def test_aggregate_run_writes_report_json_and_returns_report(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "brief.json").write_text(
                json.dumps(
                    {
                        "slug": "launch-kill-test",
                        "audience": "startup founders",
                        "channel": "landing page",
                        "goal": "validate interest before launch",
                        "pitch": "A quick way to pressure test launch copy.",
                        "evidence_status": "assumption-grounded",
                        "predicted_objections": ["missing proof"],
                        "known_objections": ["price sensitivity"],
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
            (run_dir / "personas.json").write_text(
                json.dumps(
                    [
                        {
                            "id": "founder-1",
                            "role": "founder",
                            "context": "launching a new product",
                            "constraints": ["limited budget"],
                            "decision_style": "evidence-first",
                        }
                    ],
                    indent=2,
                ),
                encoding="utf-8",
            )
            (run_dir / "reactions.jsonl").write_text(
                (ROOT / "assets" / "fixture" / "reactions.jsonl").read_text(encoding="utf-8"),
                encoding="utf-8",
            )

            report = aggregate_run(run_dir)

            written = json.loads((run_dir / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(report, written)
            self.assertEqual(report["verdict"], "RERUN")
            self.assertEqual(report["reaction_count"], 3)
            self.assertEqual(report["persona_count"], 1)
            self.assertIn("Evidence is thin; this run is assumption-grounded.", report["warnings"])


if __name__ == "__main__":
    unittest.main()
