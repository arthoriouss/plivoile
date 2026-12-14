import unittest

from plivoile_engine.document_roundtrip import evaluate


class DocumentRoundtripTests(unittest.TestCase):
    def test_roundtrip_and_negative_controls(self):
        report = evaluate()
        self.assertEqual(report["documents"], 6)
        self.assertEqual(report["gold_occurrences"], 8)
        self.assertLess(report["exact_candidates"], report["gold_occurrences"])
        self.assertEqual(report["gold_assisted_copies"], 6)
        self.assertEqual(report["byte_exact_restores"], 6)
        self.assertEqual(report["edited_word_restores"], 3)
        self.assertEqual(report["formula_preserved"], 3)
        # A known value deliberately remains in hidden package metadata.
        # The benchmark must expose the leak instead of counting a clean export.
        self.assertEqual(report["known_residual_documents"], 1)
