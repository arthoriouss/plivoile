import unittest

from plivoile_engine.benchmark import benchmark
from plivoile_engine.benchmark_corpus import corpus as v1
from plivoile_engine.benchmark_corpus_v2 import corpus as v2
from plivoile_engine.benchmark_extended import CORPUS_VERSION, corpus
from plivoile_engine.detection import FrenchRules


class ExtendedCorpusTests(unittest.TestCase):
    def test_counts_splits_and_no_exact_duplicates(self):
        cases = corpus()
        self.assertEqual(len(cases), 48)
        self.assertEqual(len({c.id for c in cases}), 48)
        self.assertEqual(len({c.text for c in cases}), 48)
        self.assertFalse({c.text for c in cases} & {c.text for c in (*v1(), *v2())})
        for split in ("dev", "holdout"):
            selected = [c for c in cases if c.split == split]
            self.assertEqual(len(selected), 24)
            self.assertEqual(sum(not c.expected for c in selected), 3)
            self.assertEqual(len({c.domain for c in selected}), 8)
            report = benchmark(FrenchRules(), selected, corpus_version=CORPUS_VERSION)
            self.assertEqual(report["corpus_version"], CORPUS_VERSION)
            self.assertEqual(report["gold_occurrences"], sum(len(c.expected) for c in selected))
