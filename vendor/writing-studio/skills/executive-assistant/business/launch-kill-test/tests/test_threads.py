import json
import tempfile
from pathlib import Path
import unittest

from scripts.threads import render_report, write_report


ROOT = Path(__file__).resolve().parents[1]


class RenderReportTests(unittest.TestCase):
    def test_escapes_html_and_includes_required_sections(self) -> None:
        report = {
            "slug": "<script>alert('x')</script>",
            "verdict": "RERUN",
            "evidence_status": "assumption-grounded",
            "warnings": ["<b>Thin evidence</b>"],
            "reasons": ["Need another pass"],
            "themes": [
                {
                    "theme_id": "proof_gap",
                    "label": "Need <more> proof",
                    "grounding": "evidence-grounded",
                    "mentions": 2,
                    "severity": "KILLER",
                    "outcomes": {"reject": 1, "hesitate": 1},
                    "persona_ids": ["founder-1", "founder-2"],
                    "triggers": ["No proof section appears before the CTA."],
                }
            ],
        }
        reactions = [
            {
                "persona_id": "founder-1",
                "outcome": "reject",
                "behavior": "asks for proof before considering a launch",
                "reasoning": "The page promises results but gives no credible proof.",
                "evidence_level": "evidence-grounded",
                "trigger": "No proof section appears before the CTA.",
                "objections": ["Needs proof <now>"],
            }
        ]

        html = render_report(report, reactions)

        self.assertIn("Verdict", html)
        self.assertIn("Evidence status", html)
        self.assertIn("Limitations", html)
        self.assertIn("Themes", html)
        self.assertIn("Realism warnings", html)
        self.assertIn("Transcripts", html)
        self.assertIn("&lt;script&gt;alert(&#x27;x&#x27;)&lt;/script&gt;", html)
        self.assertIn("Need &lt;more&gt; proof", html)
        self.assertIn("Thin evidence", html)
        self.assertIn("Needs proof &lt;now&gt;", html)
        self.assertNotIn("<script>", html)

    def test_labels_synthetic_quotes_in_transcripts(self) -> None:
        report = {
            "slug": "launch-kill-test",
            "verdict": "LAUNCH",
            "evidence_status": "evidence-grounded",
            "warnings": [],
            "reasons": ["No unresolved killer or drag objections remain."],
            "themes": [],
        }
        reactions = [
            {
                "persona_id": "founder-3",
                "outcome": "buy",
                "behavior": "likes the framing but still notices the price",
                "reasoning": "The offer seems useful, but the pricing creates light friction.",
                "evidence_level": "assumption-grounded",
                "trigger": "The plan price appears before any discount context.",
                "objections": ["Price feels high"],
            }
        ]

        html = render_report(report, reactions)

        self.assertIn("Synthetic quote", html)
        self.assertIn("founder-3", html)
        self.assertIn("Price feels high", html)


class WriteReportTests(unittest.TestCase):
    def test_writes_threads_html_in_run_directory(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp)
            (run_dir / "report.json").write_text(
                json.dumps(
                    {
                        "slug": "launch-kill-test",
                        "verdict": "RERUN",
                        "evidence_status": "assumption-grounded",
                        "warnings": ["Saturation is incomplete; the final 3 reactions introduced new themes."],
                        "reasons": ["Need another pass"],
                        "themes": [],
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
            (run_dir / "reactions.jsonl").write_text(
                (ROOT / "assets" / "fixture" / "reactions.jsonl").read_text(encoding="utf-8"),
                encoding="utf-8",
            )

            written_path = write_report(run_dir)

            self.assertEqual(written_path, run_dir / "threads.html")
            self.assertTrue(written_path.exists())
            html = written_path.read_text(encoding="utf-8")
            self.assertIn("threads.html", written_path.name)
            self.assertIn("Evidence status", html)
            self.assertIn("Transcripts", html)
            self.assertIn("Synthetic quote", html)


if __name__ == "__main__":
    unittest.main()
