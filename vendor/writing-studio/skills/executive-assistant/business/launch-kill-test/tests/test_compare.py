import json
import tempfile
from pathlib import Path
import unittest

from scripts.aggregate import aggregate_run
from scripts.compare import compare_personas, changed_fields, compare_runs


ROOT = Path(__file__).resolve().parents[1]


class ComparePersonasTests(unittest.TestCase):
    def test_accepts_identical_personas_even_if_order_changes(self) -> None:
        before = [
            {
                "id": "founder-1",
                "role": "founder",
                "context": "launching a new product",
                "constraints": ["limited budget"],
                "decision_style": "evidence-first",
            },
            {
                "id": "founder-2",
                "role": "cofounder",
                "context": "reviewing launch copy",
                "constraints": ["short on time"],
                "decision_style": "direct",
            },
        ]
        after = list(reversed(before))

        self.assertEqual(compare_personas(before, after), [])

    def test_rejects_different_persona_ids(self) -> None:
        errors = compare_personas(
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                }
            ],
            [
                {
                    "id": "founder-2",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                }
            ],
        )

        self.assertEqual(errors, ["persona IDs must match"])

    def test_rejects_changed_persona_content(self) -> None:
        errors = compare_personas(
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                }
            ],
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget", "needs approvals"],
                    "decision_style": "evidence-first",
                }
            ],
        )

        self.assertEqual(errors, ["persona founder-1 changed"])

    def test_rejects_duplicate_persona_ids_in_before_panel(self) -> None:
        errors = compare_personas(
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                },
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                },
            ],
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                }
            ],
        )

        self.assertEqual(errors, ["duplicate persona ID in before panel: founder-1"])

    def test_rejects_duplicate_persona_ids_in_after_panel(self) -> None:
        errors = compare_personas(
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                }
            ],
            [
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                },
                {
                    "id": "founder-1",
                    "role": "founder",
                    "context": "launching a new product",
                    "constraints": ["limited budget"],
                    "decision_style": "evidence-first",
                },
            ],
        )

        self.assertEqual(errors, ["duplicate persona ID in after panel: founder-1"])


class ChangedFieldsTests(unittest.TestCase):
    def test_returns_sorted_changed_field_names(self) -> None:
        before_brief = {
            "slug": "launch-kill-test",
            "audience": "startup founders",
            "channel": "landing page",
            "goal": "validate interest before launch",
            "pitch": "A quick way to test launch copy.",
            "evidence_status": "assumption-grounded",
            "predicted_objections": ["proof"],
            "known_objections": ["price"],
        }
        after_brief = dict(before_brief)
        after_brief["goal"] = "validate launch copy before launch"
        after_brief["pitch"] = "A sharper way to test launch copy."

        self.assertEqual(changed_fields(before_brief, after_brief), ["goal", "pitch"])


class CompareRunsTests(unittest.TestCase):
    def test_writes_comparison_json_and_reports_theme_diff(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            before_dir = Path(tmp) / "before"
            after_dir = Path(tmp) / "after"
            before_dir.mkdir()
            after_dir.mkdir()

            self._write_run(
                before_dir,
                pitch="A quick way to pressure test launch copy.",
                reactions=[
                    self._reaction("founder-1", "reject", ["Needs proof"], objection_ids=["proof_gap"]),
                    self._reaction("founder-2", "buy", ["Price feels high"]),
                    self._reaction("founder-3", "buy", ["Needs proof"], objection_ids=["proof_gap"]),
                ],
            )
            self._write_run(
                after_dir,
                pitch="A sharper way to pressure test launch copy.",
                reactions=[
                    self._reaction("founder-1", "buy", ["Price feels high"]),
                    self._reaction("founder-2", "buy", ["Price feels high"]),
                    self._reaction("founder-3", "reject", ["Unclear value"]),
                ],
            )

            aggregate_run(before_dir)
            aggregate_run(after_dir)

            comparison = compare_runs(before_dir, after_dir)

            self.assertEqual(
                comparison,
                {
                    "before_slug": "launch-kill-test",
                    "after_slug": "launch-kill-test",
                    "changed_fields": ["pitch"],
                    "killed_themes": [["proof_gap", "evidence-grounded"]],
                    "surviving_themes": [["price_feels_high", "evidence-grounded"]],
                    "introduced_themes": [["unclear_value", "evidence-grounded"]],
                },
            )
            self.assertEqual(
                json.loads((after_dir / "comparison.json").read_text(encoding="utf-8")),
                comparison,
            )

    def test_preserves_grounding_when_same_theme_id_changes_grounding(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            before_dir = Path(tmp) / "before"
            after_dir = Path(tmp) / "after"
            before_dir.mkdir()
            after_dir.mkdir()

            self._write_run(
                before_dir,
                reactions=[
                    self._reaction(
                        "founder-1",
                        "reject",
                        ["Needs proof"],
                        evidence_level="evidence-grounded",
                        objection_ids=["proof_gap"],
                    ),
                ],
            )
            self._write_run(
                after_dir,
                reactions=[
                    self._reaction(
                        "founder-1",
                        "reject",
                        ["Needs proof"],
                        evidence_level="assumption-grounded",
                        objection_ids=["proof_gap"],
                    ),
                ],
            )

            aggregate_run(before_dir)
            aggregate_run(after_dir)

            comparison = compare_runs(before_dir, after_dir)

            self.assertEqual(
                comparison["killed_themes"],
                [["proof_gap", "evidence-grounded"]],
            )
            self.assertEqual(
                comparison["introduced_themes"],
                [["proof_gap", "assumption-grounded"]],
            )
            self.assertEqual(comparison["surviving_themes"], [])

    def test_rejects_more_than_one_changed_field(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            before_dir = Path(tmp) / "before"
            after_dir = Path(tmp) / "after"
            before_dir.mkdir()
            after_dir.mkdir()

            self._write_run(before_dir, pitch="A quick way to pressure test launch copy.")
            self._write_run(
                after_dir,
                pitch="A sharper way to pressure test launch copy.",
                goal="validate launch copy before launch",
            )

            aggregate_run(before_dir)
            aggregate_run(after_dir)

            with self.assertRaises(ValueError) as context:
                compare_runs(before_dir, after_dir)

            self.assertIn("more than one brief field changed", str(context.exception))

    def test_rejects_mismatched_persona_ids(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            before_dir = Path(tmp) / "before"
            after_dir = Path(tmp) / "after"
            before_dir.mkdir()
            after_dir.mkdir()

            self._write_run(before_dir)
            self._write_run(after_dir, personas=[self._persona("founder-2")])

            aggregate_run(before_dir)
            aggregate_run(after_dir)

            with self.assertRaises(ValueError) as context:
                compare_runs(before_dir, after_dir)

            self.assertIn("persona IDs must match", str(context.exception))

    @staticmethod
    def _persona(persona_id: str = "founder-1") -> dict:
        return {
            "id": persona_id,
            "role": "founder",
            "context": "launching a new product",
            "constraints": ["limited budget"],
            "decision_style": "evidence-first",
        }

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

    def _write_run(
        self,
        run_dir: Path,
        pitch: str = "A quick way to pressure test launch copy.",
        goal: str = "validate interest before launch",
        personas: list[dict] | None = None,
        reactions: list[dict] | None = None,
    ) -> None:
        personas = personas or [self._persona()]
        reactions = reactions or [
            self._reaction("founder-1", "reject", ["Needs proof"], objection_ids=["proof_gap"])
        ]
        (run_dir / "brief.json").write_text(
            json.dumps(
                {
                    "slug": "launch-kill-test",
                    "audience": "startup founders",
                    "channel": "landing page",
                    "goal": goal,
                    "pitch": pitch,
                    "evidence_status": "assumption-grounded",
                    "predicted_objections": ["missing proof"],
                    "known_objections": ["price sensitivity"],
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        (run_dir / "personas.json").write_text(json.dumps(personas, indent=2), encoding="utf-8")
        (run_dir / "reactions.jsonl").write_text(
            "\n".join(json.dumps(reaction) for reaction in reactions) + "\n",
            encoding="utf-8",
        )


if __name__ == "__main__":
    unittest.main()
