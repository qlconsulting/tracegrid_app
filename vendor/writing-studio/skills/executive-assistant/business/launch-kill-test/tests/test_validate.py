import json
import tempfile
from pathlib import Path
import unittest

from scripts.validate import (
    validate_brief,
    validate_persona,
    validate_reaction,
    validate_run_directory,
)


ROOT = Path(__file__).resolve().parents[1]


class ValidateBriefTests(unittest.TestCase):
    def test_requires_core_brief_fields(self) -> None:
        errors = validate_brief({})

        self.assertEqual(
            errors,
            [
                "brief.slug is required",
                "brief.audience is required",
                "brief.channel is required",
                "brief.goal is required",
                "brief.pitch is required",
                "brief.evidence_status is required",
                "brief.predicted_objections is required",
                "brief.known_objections is required",
            ],
        )

    def test_rejects_wrong_scalar_types_in_brief(self) -> None:
        errors = validate_brief(
            {
                "slug": 123,
                "audience": "startup founders",
                "channel": "landing page",
                "goal": "validate interest before launch",
                "pitch": "A quick way to test whether launch copy will be ignored, distrusted, or rejected.",
                "evidence_status": "assumption-grounded",
                "predicted_objections": ["not enough proof"],
                "known_objections": ["price sensitivity"],
            }
        )

        self.assertEqual(errors, ["brief.slug must be a non-empty string"])

    def test_rejects_wrong_container_types_in_brief(self) -> None:
        errors = validate_brief(
            {
                "slug": "launch-kill-test",
                "audience": "startup founders",
                "channel": "landing page",
                "goal": "validate interest before launch",
                "pitch": "A quick way to test whether launch copy will be ignored, distrusted, or rejected.",
                "evidence_status": "assumption-grounded",
                "predicted_objections": {"one": "not enough proof"},
                "known_objections": "price sensitivity",
            }
        )

        self.assertEqual(
            errors,
            [
                "brief.predicted_objections must be a list",
                "brief.known_objections must be a list",
            ],
        )

    def test_rejects_malformed_brief_payload(self) -> None:
        self.assertEqual(validate_brief("not a brief"), ["brief must be an object"])

    def test_accepts_minimal_brief_fixture(self) -> None:
        with (ROOT / "assets" / "brief.minimal.json").open("r", encoding="utf-8") as fh:
            data = json.load(fh)

        self.assertEqual(validate_brief(data), [])

    def test_accepts_example_brief_fixture(self) -> None:
        with (ROOT / "assets" / "brief.example.json").open("r", encoding="utf-8") as fh:
            data = json.load(fh)

        self.assertEqual(validate_brief(data), [])


class ValidatePersonaTests(unittest.TestCase):
    def test_requires_core_persona_fields(self) -> None:
        errors = validate_persona({})

        self.assertEqual(
            errors,
            [
                "persona.id is required",
                "persona.role is required",
                "persona.context is required",
                "persona.constraints is required",
                "persona.decision_style is required",
            ],
        )

    def test_rejects_wrong_scalar_types_in_persona(self) -> None:
        errors = validate_persona(
            {
                "id": "founder-1",
                "role": 42,
                "context": "launching a new product",
                "constraints": ["limited budget"],
                "decision_style": "evidence-first",
            }
        )

        self.assertEqual(errors, ["persona.role must be a non-empty string"])

    def test_rejects_wrong_container_types_in_persona(self) -> None:
        errors = validate_persona(
            {
                "id": "founder-1",
                "role": "founder",
                "context": "launching a new product",
                "constraints": {"budget": "limited"},
                "decision_style": "evidence-first",
            }
        )

        self.assertEqual(errors, ["persona.constraints must be a list"])

    def test_rejects_malformed_persona_payload(self) -> None:
        self.assertEqual(validate_persona(["not", "a", "persona"]), ["persona must be an object"])

    def test_accepts_well_formed_persona(self) -> None:
        persona = {
            "id": "founder-1",
            "role": "founder",
            "context": "launching a new product",
            "constraints": ["limited budget"],
            "decision_style": "evidence-first",
        }

        self.assertEqual(validate_persona(persona), [])


class ValidateReactionTests(unittest.TestCase):
    def test_requires_core_reaction_fields(self) -> None:
        errors = validate_reaction({})

        self.assertEqual(
            errors,
            [
                "reaction.persona_id is required",
                "reaction.outcome is required",
                "reaction.behavior is required",
                "reaction.reasoning is required",
                "reaction.evidence_level is required",
                "reaction.trigger is required",
                "reaction.objections is required",
            ],
        )

    def test_rejects_wrong_scalar_types_in_reaction(self) -> None:
        errors = validate_reaction(
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": 99,
                "reasoning": "does not trust the claims yet",
                "evidence_level": "low",
                "trigger": "unclear proof",
                "objections": ["missing proof"],
            }
        )

        self.assertEqual(errors, ["reaction.behavior must be a non-empty string"])

    def test_rejects_wrong_container_types_in_reaction(self) -> None:
        errors = validate_reaction(
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for more proof",
                "reasoning": "does not trust the claims yet",
                "evidence_level": "low",
                "trigger": "unclear proof",
                "objections": {"missing": "proof"},
            }
        )

        self.assertEqual(errors, ["reaction.objections must be a list"])

    def test_rejects_non_list_objection_ids_in_reaction(self) -> None:
        errors = validate_reaction(
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for more proof",
                "reasoning": "does not trust the claims yet",
                "evidence_level": "low",
                "trigger": "unclear proof",
                "objections": ["missing proof"],
                "objection_ids": "proof_gap",
            }
        )

        self.assertEqual(errors, ["reaction.objection_ids must be a list"])

    def test_rejects_non_string_objection_ids_in_reaction(self) -> None:
        errors = validate_reaction(
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for more proof",
                "reasoning": "does not trust the claims yet",
                "evidence_level": "low",
                "trigger": "unclear proof",
                "objections": ["missing proof"],
                "objection_ids": ["proof_gap", 7],
            }
        )

        self.assertEqual(errors, ["reaction.objection_ids[1] must be a non-empty string"])

    def test_rejects_malformed_reaction_payload(self) -> None:
        self.assertEqual(validate_reaction(None), ["reaction must be an object"])

    def test_accepts_well_formed_reaction(self) -> None:
        reaction = {
            "persona_id": "founder-1",
            "outcome": "reject",
            "behavior": "asks for more proof",
            "reasoning": "does not trust the claims yet",
            "evidence_level": "low",
            "trigger": "unclear proof",
            "objections": ["missing proof"],
        }

        self.assertEqual(validate_reaction(reaction), [])


class ValidateRunDirectoryTests(unittest.TestCase):
    def test_accepts_complete_run_directory(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "brief.json").write_text(
                (ROOT / "assets" / "brief.example.json").read_text(encoding="utf-8"),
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
                "\n".join(
                    [
                        json.dumps(
                            {
                                "persona_id": "founder-1",
                                "outcome": "reject",
                                "behavior": "asks for more proof",
                                "reasoning": "does not trust the claims yet",
                                "evidence_level": "low",
                                "trigger": "unclear proof",
                                "objections": ["missing proof"],
                            }
                        )
                    ]
                )
                + "\n",
                encoding="utf-8",
            )

            self.assertEqual(validate_run_directory(run_dir), [])

    def test_reports_blank_reaction_lines_as_malformed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "brief.json").write_text(
                (ROOT / "assets" / "brief.example.json").read_text(encoding="utf-8"),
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
                    ]
                ),
                encoding="utf-8",
            )
            (run_dir / "reactions.jsonl").write_text("\n", encoding="utf-8")

            self.assertEqual(
                validate_run_directory(run_dir),
                ["reactions.jsonl line 1 is blank"],
            )

    def test_reports_invalid_jsonl_as_malformed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "brief.json").write_text(
                (ROOT / "assets" / "brief.example.json").read_text(encoding="utf-8"),
                encoding="utf-8",
            )
            (run_dir / "personas.json").write_text("[]", encoding="utf-8")
            (run_dir / "reactions.jsonl").write_text("{not json}\n", encoding="utf-8")

            self.assertEqual(
                validate_run_directory(run_dir),
                ["reactions.jsonl line 1 is not valid JSON: Expecting property name enclosed in double quotes"],
            )

    def test_rejects_personas_json_that_is_not_a_list(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "brief.json").write_text(
                (ROOT / "assets" / "brief.example.json").read_text(encoding="utf-8"),
                encoding="utf-8",
            )
            (run_dir / "personas.json").write_text(json.dumps({"id": "founder-1"}), encoding="utf-8")
            (run_dir / "reactions.jsonl").write_text("", encoding="utf-8")

            self.assertEqual(
                validate_run_directory(run_dir),
                [
                    "personas.json must be a list",
                ],
            )

    def test_reports_file_path_as_not_a_directory(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            file_path = Path(tmp) / "run.json"
            file_path.write_text("{}", encoding="utf-8")

            self.assertEqual(
                validate_run_directory(file_path),
                [f"run directory is not a directory: {file_path}"],
            )

    def test_reports_missing_run_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)

            self.assertEqual(
                validate_run_directory(run_dir),
                [
                    "run directory missing brief.json",
                    "run directory missing personas.json",
                    "run directory missing reactions.jsonl",
                ],
            )


if __name__ == "__main__":
    unittest.main()
