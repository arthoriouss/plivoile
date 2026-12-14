import unittest

from plivoile_engine.contracts import Detection
from plivoile_engine.onnx_gliner import parity


class OnnxParityTests(unittest.TestCase):
    def test_candidate_delta_uses_exact_category_and_boundaries(self):
        old = [Detection(0, 3, "PER", "gliner"), Detection(4, 7, "ORG", "gliner")]
        new = [Detection(0, 3, "PER", "gliner", 0.6), Detection(4, 8, "ORG", "gliner")]
        self.assertEqual(parity(old, new), {"unchanged": 1, "lost": 1, "added": 1})
