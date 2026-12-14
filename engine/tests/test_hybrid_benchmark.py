import unittest

from plivoile_engine.detection import FrenchRules
from plivoile_engine.hybrid_benchmark import evaluate, suites


class HybridBenchmarkTests(unittest.TestCase):
    def test_frozen_holdouts_and_baseline(self):
        self.assertEqual([len(cases) for _, _, cases in suites()], [24, 32, 32, 24, 16, 24])
        self.assertTrue(all(c.split == "holdout" for _, _, cases in suites() for c in cases))
        reports, peak = evaluate(FrenchRules(), lambda: 10)
        self.assertEqual(peak, 10)
        for report in reports.values():
            self.assertEqual(report["rules"]["exact"], report["hybrid"]["exact"])
            self.assertEqual(report["rules"]["coverage"], report["hybrid"]["coverage"])
