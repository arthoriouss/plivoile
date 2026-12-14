import unittest

from plivoile_engine.onnx_fp32_validation import compare


class Fp32Tests(unittest.TestCase):
    def report(self, hits):
        return {"suite": "core", "system": "test", "model_revision": "fixed",
                "synthetic_candidate_keys": {"a": hits}}

    def test_exact_parity_and_empty_failure(self):
        old = self.report([[0, 3, "PER"]])
        self.assertTrue(compare(old, old)["exact_parity"])
        self.assertFalse(compare(old, self.report([]))["exact_parity"])
        self.assertFalse(compare(self.report([]), self.report([]))["exact_parity"])

    def test_boundary_change_counts_as_loss(self):
        result = compare(self.report([[0, 3, "PER"]]), self.report([[0, 4, "PER"]]))
        self.assertEqual((result["lost"], result["added"]), (1, 1))
