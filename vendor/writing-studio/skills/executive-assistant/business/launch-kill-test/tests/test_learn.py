import tempfile
from pathlib import Path
import unittest

from scripts.learn import calculate_recall, load_profile, record_outcome, record_run


class LoadProfileTests(unittest.TestCase):
    def test_load_profile_returns_default_shape_for_new_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            profile = load_profile(Path(tmp))

        self.assertEqual(
            profile,
            {
                "runs": [],
                "outcomes": [],
                "confirmed_themes": [],
                "rejected_themes": [],
                "theme_facts": {},
            },
        )


class RecordRunTests(unittest.TestCase):
    def test_record_run_appends_without_overwriting_prior_runs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            profile_path = Path(tmp) / "profile.json"

            first = record_run(
                profile_path,
                {"run_id": "run-001", "predicted_themes": ["proof_gap"]},
            )
            second = record_run(
                profile_path,
                {"run_id": "run-002", "predicted_themes": ["price_feels_high"]},
            )

        self.assertEqual(first["runs"][0]["run_id"], "run-001")
        self.assertEqual([run["run_id"] for run in second["runs"]], ["run-001", "run-002"])


class CalculateRecallTests(unittest.TestCase):
    def test_calculate_recall_prefers_explicit_predicted_to_heard_mapping(self) -> None:
        recall = calculate_recall(
            predicted=["proof_gap", "price_feels_high"],
            heard=["proof_gap::needs_case_studies", "price_feels_high::pricing_shock"],
        )

        self.assertEqual(recall["matched_count"], 2)
        self.assertEqual(recall["missed_predicted"], [])
        self.assertEqual(
            recall["matches"],
            [
                {
                    "predicted_theme": "proof_gap",
                    "heard_theme": "needs_case_studies",
                    "match_type": "explicit",
                },
                {
                    "predicted_theme": "price_feels_high",
                    "heard_theme": "pricing_shock",
                    "match_type": "explicit",
                },
            ],
        )

    def test_calculate_recall_marks_token_overlap_as_floor(self) -> None:
        recall = calculate_recall(
            predicted=["lack_social_proof", "price_feels_high"],
            heard=["social proof missing", "other concern"],
        )

        self.assertEqual(recall["matched_count"], 1)
        self.assertEqual(recall["missed_predicted"], ["price_feels_high"])
        self.assertEqual(
            recall["matches"],
            [
                {
                    "predicted_theme": "lack_social_proof",
                    "heard_theme": "social proof missing",
                    "match_type": "token-overlap-floor",
                }
            ],
        )


class RecordOutcomeTests(unittest.TestCase):
    def test_record_outcome_appends_and_preserves_confirmed_and_rejected_theme_facts(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            profile_path = Path(tmp) / "profile.json"
            record_run(
                profile_path,
                {"run_id": "run-001", "predicted_themes": ["proof_gap", "price_feels_high"]},
            )

            first = record_outcome(
                profile_path,
                {
                    "run_id": "run-001",
                    "predicted": ["proof_gap", "price_feels_high"],
                    "heard": ["proof_gap::needs_case_studies"],
                    "confirmed_themes": ["proof_gap"],
                    "rejected_themes": ["price_feels_high"],
                },
            )
            second = record_outcome(
                profile_path,
                {
                    "run_id": "run-001",
                    "predicted": ["proof_gap"],
                    "heard": ["social proof missing"],
                    "confirmed_themes": ["lack_social_proof"],
                    "rejected_themes": ["proof_gap"],
                },
            )

        self.assertEqual(len(first["outcomes"]), 1)
        self.assertEqual(len(second["outcomes"]), 2)
        self.assertEqual(second["confirmed_themes"], ["lack_social_proof", "proof_gap"])
        self.assertEqual(second["rejected_themes"], ["price_feels_high", "proof_gap"])
        self.assertEqual(
            second["theme_facts"],
            {
                "lack_social_proof": {"confirmed": ["run-001"], "rejected": []},
                "price_feels_high": {"confirmed": [], "rejected": ["run-001"]},
                "proof_gap": {"confirmed": ["run-001"], "rejected": ["run-001"]},
            },
        )

    def test_record_outcome_rejects_malformed_outcomes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            profile_path = Path(tmp) / "profile.json"

            with self.assertRaises(ValueError) as context:
                record_outcome(
                    profile_path,
                    {
                        "run_id": "run-001",
                        "predicted": ["proof_gap"],
                        "heard": ["::missing-predicted-theme"],
                    },
                )

        self.assertEqual(
            str(context.exception),
            "heard[0] must use non-empty predicted_theme::heard_theme segments",
        )


if __name__ == "__main__":
    unittest.main()
