import unittest

from plivoile_engine.benchmark import benchmark
from plivoile_engine.benchmark_corpus import corpus as v1
from plivoile_engine.benchmark_corpus_v2 import corpus as v2
from plivoile_engine.benchmark_extended import corpus as extension_a
from plivoile_engine.benchmark_extension_b import corpus as extension_b
from plivoile_engine.benchmark_extension_c import CORPUS_VERSION, corpus
from plivoile_engine.detection import FrenchRules
from plivoile_engine.gliner_benchmark import select_nlp_cases


class ExtensionCTests(unittest.TestCase):
    def test_authored_cases_and_benchmark_selection(self):
        cases = corpus()
        self.assertEqual(len(cases), 48)
        self.assertEqual(len({c.id for c in cases}), 48)
        self.assertEqual(len({c.text for c in cases}), 48)
        older = (*v1(), *v2(), *extension_a(), *extension_b())
        self.assertFalse({c.text for c in cases} & {c.text for c in older})
        for split in ("dev", "holdout"):
            selected = tuple(c for c in cases if c.split == split)
            self.assertEqual(len(selected), 24)
            self.assertEqual(len({c.domain for c in selected}), 8)
            self.assertEqual(sum(not c.expected for c in selected), 3)
            self.assertEqual(select_nlp_cases("extension-c", split, "core"),
                             (CORPUS_VERSION, selected))
            report = benchmark(FrenchRules(), selected, corpus_version=CORPUS_VERSION)
            self.assertEqual(report["gold_occurrences"],
                             sum(len(c.expected) for c in selected))
        with self.assertRaises(ValueError):
            select_nlp_cases("extension-c", "holdout", "unicode")
