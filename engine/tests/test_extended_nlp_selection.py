import unittest

from plivoile_engine.benchmark_extended import CORPUS_VERSION, corpus
from plivoile_engine.gliner_benchmark import select_nlp_cases
from plivoile_engine.benchmark import select_cases


class ExtendedNlpSelectionTests(unittest.TestCase):
    def test_extension_selects_frozen_split(self):
        for split in ("dev", "holdout"):
            version, cases = select_nlp_cases("extension-a", split, "core")
            self.assertEqual(version, CORPUS_VERSION)
            self.assertEqual(cases, tuple(c for c in corpus() if c.split == split))
            self.assertEqual(len(cases), 24)

    def test_existing_benchmarks_unchanged(self):
        for version in ("v1", "v2"):
            self.assertEqual(select_nlp_cases(version, "holdout", "core"),
                             select_cases(version, "holdout", "core"))

    def test_unsupported_suite_and_split(self):
        for split, suite in (("dev", "unicode"), ("all", "core")):
            with self.assertRaises(ValueError):
                select_nlp_cases("extension-a", split, suite)
