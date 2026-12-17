import os
import unittest
from unittest import mock

from plivoile_engine.contracts import Detection
from plivoile_engine.onnx_gliner import parity, threads


class OnnxParityTests(unittest.TestCase):
    def test_candidate_delta_uses_exact_category_and_boundaries(self):
        old = [Detection(0, 3, "PER", "gliner"), Detection(4, 7, "ORG", "gliner")]
        new = [Detection(0, 3, "PER", "gliner", 0.6), Detection(4, 8, "ORG", "gliner")]
        self.assertEqual(parity(old, new), {"unchanged": 1, "lost": 1, "added": 1})


class ThreadTests(unittest.TestCase):
    def test_threads_come_from_the_host_within_bounds(self):
        for value, expected in [("6", 6), ("8", 8), ("", 2), ("1", 2), ("64", 2), ("x", 2)]:
            with mock.patch.dict(os.environ, {"PLIVOILE_THREADS": value}):
                self.assertEqual(threads(), expected)
