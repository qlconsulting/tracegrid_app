import ast
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scripts.aggregate import compute_verdict

ROOT = Path(__file__).resolve().parents[1]
PACKAGE_FILES = [
    ROOT / "SKILL.md",
    ROOT / "README.md",
    ROOT / "scripts" / "run.py",
    ROOT / "references" / "consult.md",
    ROOT / "references" / "evidence.md",
    ROOT / "references" / "personas.md",
    ROOT / "references" / "simulation.md",
    ROOT / "references" / "diagnosis.md",
    ROOT / "references" / "rewrite.md",
    ROOT / "references" / "calibration.md",
]
ALLOWED_NON_STDLIB_IMPORTS = {"scripts", "__future__"}


class PackageContractTests(unittest.TestCase):
    def test_required_package_files_exist(self) -> None:
        missing = [str(path.relative_to(ROOT)) for path in PACKAGE_FILES if not path.exists()]

        self.assertEqual(missing, [])

    def test_skill_package_uses_exact_verdict_language_and_no_forecast_language(self) -> None:
        package_text = "\n".join(path.read_text(encoding="utf-8") for path in PACKAGE_FILES)

        self.assertIn("exact verdicts LAUNCH/RERUN/STOP", package_text)
        self.assertIn("LAUNCH", package_text)
        self.assertIn("RERUN", package_text)
        self.assertIn("STOP", package_text)
        self.assertIn("no conversion-rate forecast", package_text)
        self.assertIn("non-predictive", package_text)

    def test_skill_requests_optional_honest_appsumo_feedback_only_after_value(self) -> None:
        skill_text = (ROOT / "SKILL.md").read_text(encoding="utf-8")

        normalized = skill_text.lower()
        self.assertIn("honest review on appsumo", normalized)
        self.assertIn("only after delivering a useful result", normalized)
        self.assertIn("never ask for a positive review", normalized)
        self.assertIn("if the user declines, do not ask again", normalized)

    def test_skill_package_invokes_helper_contracts_and_same_persona_revision_rule(self) -> None:
        skill_text = (ROOT / "SKILL.md").read_text(encoding="utf-8")

        self.assertIn("scripts/validate.py", skill_text)
        self.assertIn("scripts/aggregate.py", skill_text)
        self.assertIn("scripts/compare.py", skill_text)
        self.assertIn("scripts/learn.py", skill_text)
        self.assertIn("scripts/threads.py", skill_text)
        self.assertIn("scripts/run.py", skill_text)
        self.assertIn("same-persona", skill_text)

    def test_skill_package_documents_run_directory_contract_and_cli_examples(self) -> None:
        skill_text = (ROOT / "SKILL.md").read_text(encoding="utf-8")

        self.assertIn("brief.json", skill_text)
        self.assertIn("personas.json", skill_text)
        self.assertIn("reactions.jsonl", skill_text)
        self.assertIn("python scripts/run.py validate", skill_text)
        self.assertIn("python scripts/run.py aggregate", skill_text)
        self.assertIn("python scripts/run.py compare", skill_text)
        self.assertIn("python scripts/run.py learn outcome", skill_text)
        self.assertIn("python scripts/run.py report", skill_text)

    def test_skill_and_diagnosis_docs_match_stop_and_rerun_warning_semantics(self) -> None:
        expected_stop = (
            "STOP only when evidence-grounded killer objections remain and there are no thin-evidence, "
            "saturation, or realism warnings."
        )
        expected_rerun = (
            "If evidence is thin, saturation is incomplete, or realism warnings appear, the verdict is RERUN."
        )

        for path in [ROOT / "SKILL.md", ROOT / "references" / "diagnosis.md"]:
            text = path.read_text(encoding="utf-8")
            self.assertIn(expected_stop, text)
            self.assertIn(expected_rerun, text)

    def test_cli_help_lists_supported_commands(self) -> None:
        result = self._run_cli("--help")

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertIn("validate", result.stdout)
        self.assertIn("aggregate", result.stdout)
        self.assertIn("compare", result.stdout)
        self.assertIn("learn", result.stdout)
        self.assertIn("report", result.stdout)

    def test_cli_subcommand_help_is_available(self) -> None:
        command_variants = [
            ("validate", "--help"),
            ("aggregate", "--help"),
            ("compare", "--help"),
            ("learn", "--help"),
            ("learn", "outcome", "--help"),
            ("report", "--help"),
        ]

        for command in command_variants:
            with self.subTest(command=command):
                result = self._run_cli(*command)
                self.assertEqual(result.returncode, 0, msg=result.stderr)

    def test_cli_validate_aggregate_and_report_behave_on_valid_run_fixture(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / "run"
            run_dir.mkdir()
            self._write_valid_run(run_dir)

            validate_result = self._run_cli("validate", str(run_dir))
            self.assertEqual(validate_result.returncode, 0, msg=validate_result.stderr)
            self.assertIn('"ok": true', validate_result.stdout)

            aggregate_result = self._run_cli("aggregate", str(run_dir))
            self.assertEqual(aggregate_result.returncode, 0, msg=aggregate_result.stderr)
            self.assertTrue((run_dir / "report.json").exists())
            self.assertIn('"verdict": "STOP"', aggregate_result.stdout)

            report_result = self._run_cli("report", str(run_dir))
            self.assertEqual(report_result.returncode, 0, msg=report_result.stderr)
            self.assertTrue((run_dir / "threads.html").exists())
            self.assertIn('"verdict": "STOP"', report_result.stdout)

    def test_compute_verdict_behavior_matches_documented_stop_warning_rules(self) -> None:
        grounded_killer = [
            {
                "theme_id": "proof_gap",
                "grounding": "evidence-grounded",
                "severity": "KILLER",
                "mentions": 4,
                "outcomes": {"reject": 2, "hesitate": 2},
            }
        ]

        clean = compute_verdict(
            grounded_killer,
            {"complete": True, "new_theme_ids": [], "window": 3},
            "evidence-grounded",
        )
        warned = compute_verdict(
            grounded_killer,
            {"complete": False, "new_theme_ids": ["proof_gap"], "window": 3},
            "evidence-grounded",
        )

        self.assertEqual(clean["verdict"], "STOP")
        self.assertEqual(clean["warnings"], [])
        self.assertEqual(warned["verdict"], "RERUN")
        self.assertIn(
            "Saturation is incomplete; the final 3 reactions introduced new themes.",
            warned["warnings"],
        )

    def _run_cli(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "run.py"), *args],
            capture_output=True,
            text=True,
            cwd=ROOT,
            check=False,
        )

    def _write_valid_run(self, run_dir: Path) -> None:
        (run_dir / "brief.json").write_text(
            json.dumps(
                {
                    "slug": "launch-kill-test",
                    "audience": "startup founders",
                    "channel": "landing page",
                    "goal": "validate interest before launch",
                    "pitch": "A quick way to pressure test launch copy.",
                    "evidence_status": "evidence-grounded",
                    "predicted_objections": ["missing proof"],
                    "known_objections": ["missing proof"],
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        (run_dir / "personas.json").write_text(
            json.dumps(
                [
                    self._persona("founder-1"),
                    self._persona("founder-2"),
                    self._persona("founder-3"),
                    self._persona("founder-4"),
                ],
                indent=2,
            ),
            encoding="utf-8",
        )
        (run_dir / "reactions.jsonl").write_text(
            "\n".join(
                json.dumps(
                    self._reaction(persona_id, outcome)
                )
                for persona_id, outcome in [
                    ("founder-1", "reject"),
                    ("founder-2", "hesitate"),
                    ("founder-3", "reject"),
                    ("founder-4", "hesitate"),
                ]
            )
            + "\n",
            encoding="utf-8",
        )

    def _persona(self, persona_id: str) -> dict:
        return {
            "id": persona_id,
            "role": "founder",
            "context": "launching a new product",
            "constraints": ["limited budget"],
            "decision_style": "evidence-first",
        }

    def _reaction(self, persona_id: str, outcome: str) -> dict:
        return {
            "persona_id": persona_id,
            "outcome": outcome,
            "behavior": "asks for proof before acting",
            "reasoning": "the launch copy does not prove the promise yet",
            "evidence_level": "evidence-grounded",
            "trigger": "the page makes a strong promise before showing proof",
            "objections": ["Needs proof"],
            "objection_ids": ["proof_gap"],
        }


class ScriptImportContractTests(unittest.TestCase):
    def test_scripts_use_only_stdlib_or_local_imports(self) -> None:
        violations: list[str] = []

        for path in sorted((ROOT / "scripts").glob("*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self._assert_allowed_import(path, alias.name, violations)
                elif isinstance(node, ast.ImportFrom):
                    module_name = node.module or ""
                    if node.level:
                        continue
                    self._assert_allowed_import(path, module_name, violations)

        self.assertEqual(violations, [])

    def _assert_allowed_import(self, path: Path, module_name: str, violations: list[str]) -> None:
        root_module = module_name.split(".", 1)[0]
        if not root_module:
            return
        if root_module in ALLOWED_NON_STDLIB_IMPORTS:
            return
        if root_module in sys.stdlib_module_names:
            return
        violations.append(f"{path.relative_to(ROOT)} imports non-stdlib module {root_module}")


if __name__ == "__main__":
    unittest.main()
