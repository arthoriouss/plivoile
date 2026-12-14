import unittest

from plivoile_engine.benchmark import benchmark
from plivoile_engine.benchmark_corpus import case, corpus
from plivoile_engine.contracts import Detection
from plivoile_engine.detection import FrenchRules


class FixedDetector:
    def __init__(self, hits):
        self.hits = hits

    def detect(self, text):
        return self.hits


class BenchmarkTests(unittest.TestCase):
    def test_corpus_structure_and_splits(self):
        cases = corpus()
        self.assertEqual(len(cases), 48)
        self.assertEqual(len({c.id for c in cases}), 48)
        self.assertEqual(len({c.text for c in cases}), 48)
        for split in ("dev", "holdout"):
            selected = [c for c in cases if c.split == split]
            self.assertEqual(len(selected), 24)
            self.assertEqual(sum(not c.expected for c in selected), 3)
            self.assertEqual({c.difficulty for c in selected}, {"easy", "medium", "hard"})
            self.assertEqual(
                {kind for c in selected for _, _, kind in c.expected},
                {"PER", "ORG", "ADR", "EMAIL", "TEL", "IBAN", "TVA", "SIREN", "SIRET", "REF", "EMP"},
            )
            for c in selected:
                self.assertTrue(all(c.text[start:end] for start, end, _ in c.expected))

    def test_repeated_values_are_separate_occurrences(self):
        sample = case("x", "dev", "easy", "test", ("PER", "abc"), " ", ("PER", "abc"))
        result = benchmark(FixedDetector([Detection(0, 3, "PER", "test")]), [sample])
        self.assertEqual(result["exact"]["recall"], 0.5)
        self.assertEqual(result["coverage"]["uncovered_occurrences"], 1)
        self.assertEqual(result["coverage"]["fully_covered_sensitive_documents"], 0)

    def test_wrong_category_has_boundary_and_coverage_credit_only(self):
        sample = case("x", "dev", "easy", "test", ("PER", "abc"))
        result = benchmark(FixedDetector([Detection(0, 3, "ORG", "test")]), [sample])
        self.assertEqual(result["exact"]["f1"], 0)
        self.assertEqual(result["boundary_only"]["f1"], 1)
        self.assertEqual(result["coverage"]["fully_covered_occurrences"], 1)
        self.assertEqual(result["macro_f1_gold_categories"], 0)

    def test_partial_and_adjacent_candidates(self):
        sample = case("x", "dev", "hard", "test", ("PER", "abcdef"))
        partial = benchmark(FixedDetector([Detection(0, 3, "PER", "test")]), [sample])
        self.assertEqual(partial["coverage"]["uncovered_occurrences"], 1)
        complete = benchmark(FixedDetector([
            Detection(0, 3, "PER", "test"), Detection(3, 6, "PER", "test")
        ]), [sample])
        self.assertEqual(complete["coverage"]["uncovered_occurrences"], 0)
        self.assertEqual(complete["exact"]["f1"], 0)

    def test_duplicate_candidates_and_negative_documents(self):
        sample = case("x", "dev", "easy", "negative", "abc")
        hit = Detection(0, 3, "PER", "test")
        result = benchmark(FixedDetector([hit, hit]), [sample])
        self.assertEqual(result["duplicate_candidates"], 1)
        self.assertEqual(result["exact"]["fp"], 1)
        self.assertIsNone(result["exact"]["recall"])
        self.assertEqual(result["coverage"]["negative_documents_with_candidates"], 1)

    def test_invalid_predictions_and_duplicate_cases_fail(self):
        sample = case("x", "dev", "easy", "test", "abc")
        with self.assertRaises(ValueError):
            benchmark(FixedDetector([Detection(0, 4, "PER", "test")]), [sample])
        with self.assertRaises(ValueError):
            benchmark(FrenchRules(), [sample, sample])

    def test_rules_run_on_both_splits_and_report_consistent_totals(self):
        for split in ("dev", "holdout"):
            report = benchmark(FrenchRules(), [c for c in corpus() if c.split == split])
            exact = report["exact"]
            self.assertEqual(exact["tp"] + exact["fn"], report["gold_occurrences"])
            self.assertEqual(sum(c["tp"] for c in report["breakdown"]["category"].values()), exact["tp"])
            self.assertGreaterEqual(report["coverage"]["fully_covered_occurrences"], exact["tp"])
            self.assertGreater(report["coverage"]["uncovered_occurrences"], 0)
