import tempfile
import unittest
from pathlib import Path

from plivoile_engine.onnx_fp32_validation import compare
from plivoile_engine.onnx_variants import convert, summary


def report(backend, hits, recall=0.5):
    return {
        "suite": "core", "system": "test", "model_revision": "fixed", "backend": backend,
        "graph_bytes": 2**20, "initialization_seconds": 1.0,
        "rss_sampled_high_water": 2**21,
        "benchmark": {"exact": {"recall": recall, "precision": None}},
        "synthetic_candidate_keys": {"a": hits},
    }


class VariantTests(unittest.TestCase):
    def test_summary_reports_losses_against_fp32(self):
        fp32, int8 = report("fp32", [[0, 3, "PER"]]), report("int8", [[0, 4, "PER"]], 0.25)
        table = summary([fp32, int8], {("core", "int8"): compare(fp32, int8)})
        self.assertIn("| core | fp32 | 1 | 0.500 | - | - | - | 1.0 | 2 |", table)
        self.assertIn("| core | int8 | 1 | 0.250 | - | 1 | 1 | 1.0 | 2 |", table)

    def test_conversion_refuses_unknown_variant_and_existing_target(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(ValueError):
                convert(root, root / "new", "int4")
            with self.assertRaises(ValueError):
                convert(root, root, "fp16")
            with self.assertRaises(ValueError):
                convert(root, root / "new", "int8")


if __name__ == "__main__":
    unittest.main()
