"""Unit and CLI regression checks for account-level spend qualification."""
import copy
import contextlib
import io
import json
import subprocess
import sys
import unittest
from unittest.mock import patch
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[2] / "skills" / "volt-agentic-finance"
sys.path.insert(0, str(PACKAGE / "scripts"))
from estimate import estimate, load_input, main


class SpendTests(unittest.TestCase):
    def setUp(self):
        self.data = load_input((PACKAGE / "examples/account.json").read_text())

    def test_reconciliation_and_workstreams(self):
        result = estimate(self.data)
        totals = result["totals"]
        self.assertEqual(totals["gross_external_consulting"]["known_subtotal"], "1000000")
        self.assertEqual(totals["eligible"]["known_subtotal"], "600000")
        self.assertEqual(totals["contestable"]["known_subtotal"], "240000")
        self.assertEqual(totals["excluded"]["known_subtotal"], "300000")
        self.assertTrue(all(row["complete"] for row in totals.values()))
        self.assertEqual(len(result["workstreams"]), 3)
        self.assertEqual(len(result["lines"]), 4)

    def test_unknown_is_explicit_at_each_stage(self):
        self.data["records"][0]["contestable_share"] = None
        totals = estimate(self.data)["totals"]
        self.assertTrue(totals["eligible"]["complete"])
        self.assertFalse(totals["contestable"]["complete"])
        self.assertEqual(totals["contestable"]["unknown_record_ids"], ["L1"])
        self.data["records"][0]["amount"] = None
        self.assertFalse(estimate(self.data)["totals"]["gross_external_consulting"]["complete"])

    def test_zero_share_rules_out_a_contribution(self):
        self.data["records"][0].update(amount=None, eligible_share=0, contestable_share=None)
        result = estimate(self.data)["lines"][0]
        self.assertEqual(result["contestable"], "0")
        self.assertEqual(result["eligible"], "0")

    def test_rejects_duplicate_lines_or_sources(self):
        for field in ("source_ref", "id"):
            data = copy.deepcopy(self.data)
            data["records"][1][field] = " " + data["records"][0][field].lower()
            with self.subTest(field=field), self.assertRaises(ValueError):
                estimate(data)

    def test_invalid_inputs(self):
        for field, value in (("eligible_share", 1.1), ("amount", -1), ("amount", True),
                             ("source_ref", ""), ("category", "internal"), ("currency", "USD"),
                             ("period", "FY2025"), ("win_probability", 0.5), ("amount", "NaN"),
                             ("amount", "0.000000001")):
            data = copy.deepcopy(self.data)
            data["records"][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                estimate(data)
        for field, value in (("records", []), ("currency", "bad"), ("period", "")):
            with self.subTest(field=field), self.assertRaises(ValueError):
                estimate({**self.data, field: value})
        self.data["records"][-1]["eligible_share"] = 1
        with self.assertRaises(ValueError):
            estimate(self.data)

    def test_file_entrypoint_and_error(self):
        with patch.object(sys, "argv", ["estimate.py", str(PACKAGE / "examples/account.json")]):
            with contextlib.redirect_stdout(io.StringIO()) as output:
                main()
        self.assertEqual(json.loads(output.getvalue())["period"], "FY2026")
        with patch.object(sys, "argv", ["estimate.py", str(PACKAGE / "examples/missing.json")]):
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as exit_context:
                main()
        self.assertEqual(exit_context.exception.code, 2)

    def test_rejects_ambiguous_json(self):
        for payload in ('{"amount": 1, "amount": 2}', '{"amount": NaN}'):
            with self.assertRaises(ValueError):
                load_input(payload)

    def test_cli(self):
        cmd = [sys.executable, str(PACKAGE / "scripts/estimate.py")]
        ok = subprocess.run(cmd + [str(PACKAGE / "examples/account.json")], capture_output=True, text=True)
        self.assertEqual(ok.returncode, 0, ok.stderr)
        self.assertEqual(json.loads(ok.stdout)["currency"], "CAD")
        stdin = subprocess.run(cmd + ["-"], input=(PACKAGE / "examples/account.json").read_text(),
                               capture_output=True, text=True)
        self.assertEqual(stdin.returncode, 0, stdin.stderr)
        self.assertEqual(ok.stdout, stdin.stdout)
        bad = subprocess.run(cmd + [str(PACKAGE / "examples/missing.json")], capture_output=True, text=True)
        self.assertEqual(bad.returncode, 2)
        self.assertFalse(bad.stdout)


if __name__ == "__main__":
    unittest.main()
