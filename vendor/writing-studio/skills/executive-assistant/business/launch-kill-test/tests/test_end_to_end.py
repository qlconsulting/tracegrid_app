from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from scripts.aggregate import aggregate_run
from scripts.compare import compare_runs
from scripts.learn import record_outcome
from scripts.validate import validate_run_directory


ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures"
CLI = ROOT / "scripts" / "run.py"


class EndToEndFixtureTests(unittest.TestCase):
    def test_grounded_run_produces_stop_report_and_html(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = self._materialize("launch_v1.json", Path(tmp) / "v1")
            self.assertEqual(validate_run_directory(run_dir), [])

            result = self._cli("aggregate", str(run_dir))
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads((run_dir / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["verdict"], "STOP")
            self.assertEqual(report["saturation"]["complete"], True)
            self.assertEqual(report["warnings"], [])

            report_result = self._cli("report", str(run_dir))
            self.assertEqual(report_result.returncode, 0, report_result.stderr)
            self.assertTrue((run_dir / "threads.html").exists())

    def test_assumption_only_and_optimistic_runs_are_rerun_with_warnings(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = self._materialize("launch_v2.json", Path(tmp) / "assumption")
            brief = json.loads((run_dir / "brief.json").read_text(encoding="utf-8"))
            brief["evidence_status"] = "assumption-grounded"
            (run_dir / "brief.json").write_text(json.dumps(brief), encoding="utf-8")
            reactions = self._read_reactions(run_dir)
            for reaction in reactions:
                reaction["evidence_level"] = "assumption-grounded"
            self._write_reactions(run_dir, reactions)

            report = aggregate_run(run_dir)
            self.assertEqual(report["verdict"], "RERUN")
            self.assertTrue(any("Evidence is thin" in warning for warning in report["warnings"]))

            optimistic = self._materialize("launch_v2.json", Path(tmp) / "optimistic")
            optimistic_reactions = self._read_reactions(optimistic)
            for reaction in optimistic_reactions:
                reaction["outcome"] = "buy"
            self._write_reactions(optimistic, optimistic_reactions)
            optimistic_report = aggregate_run(optimistic)
            self.assertEqual(optimistic_report["verdict"], "RERUN")
            self.assertIn("implausibly optimistic", optimistic_report["warnings"][0])

    def test_same_panel_one_field_revision_produces_theme_diff_and_recall(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            before = self._materialize("launch_v1.json", Path(tmp) / "before")
            after = self._materialize("launch_v2.json", Path(tmp) / "after")
            self.assertEqual(self._cli("aggregate", str(before)).returncode, 0)
            self.assertEqual(self._cli("aggregate", str(after)).returncode, 0)

            comparison = compare_runs(before, after)
            self.assertEqual(comparison["changed_fields"], ["pitch"])
            self.assertIn(["proof_gap", "evidence-grounded"], comparison["killed_themes"])
            self.assertIn(["setup_friction", "evidence-grounded"], comparison["introduced_themes"])

            profile_path = Path(tmp) / "learning" / "profile.json"
            profile = record_outcome(
                profile_path,
                {
                    "run_id": "launch-v1",
                    "predicted": ["proof_gap"],
                    "heard": ["proof_gap::buyers cite missing proof"],
                    "confirmed_themes": ["proof_gap"],
                    "rejected_themes": [],
                },
            )
            self.assertEqual(profile["outcomes"][0]["recall"]["recall"], 1.0)
            self.assertEqual(profile["confirmed_themes"], ["proof_gap"])

            cli_profile = Path(tmp) / "learning-cli" / "profile.json"
            outcome_path = Path(tmp) / "learning-cli" / "outcome.json"
            outcome_path.parent.mkdir()
            outcome_path.write_text(
                json.dumps(
                    {
                        "run_id": "launch-v1-cli",
                        "predicted": ["proof_gap"],
                        "heard": ["proof_gap::buyers cite missing proof"],
                        "confirmed_themes": ["proof_gap"],
                        "rejected_themes": [],
                    }
                ),
                encoding="utf-8",
            )
            learn_result = self._cli("learn", "outcome", str(cli_profile), str(outcome_path))
            self.assertEqual(learn_result.returncode, 0, learn_result.stderr)
            self.assertEqual(
                json.loads(cli_profile.read_text(encoding="utf-8"))["outcomes"][0]["recall"]["recall"],
                1.0,
            )

    def _materialize(self, fixture_name: str, run_dir: Path) -> Path:
        fixture = json.loads((FIXTURES / fixture_name).read_text(encoding="utf-8"))
        run_dir.mkdir(parents=True)
        (run_dir / "brief.json").write_text(json.dumps(fixture["brief"], indent=2), encoding="utf-8")
        (run_dir / "personas.json").write_text(json.dumps(fixture["personas"], indent=2), encoding="utf-8")
        self._write_reactions(run_dir, fixture["reactions"])
        return run_dir

    def _read_reactions(self, run_dir: Path) -> list[dict]:
        return [json.loads(line) for line in (run_dir / "reactions.jsonl").read_text(encoding="utf-8").splitlines()]

    def _write_reactions(self, run_dir: Path, reactions: list[dict]) -> None:
        (run_dir / "reactions.jsonl").write_text(
            "\n".join(json.dumps(reaction) for reaction in reactions) + "\n",
            encoding="utf-8",
        )

    def _cli(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(CLI), *args],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )


if __name__ == "__main__":
    unittest.main()
