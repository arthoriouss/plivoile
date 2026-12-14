import unittest

from plivoile_engine.contracts import Detection
from plivoile_engine.hybrid_policy import HybridReviewDetector, review_groups


class Fixed:
    def __init__(self, hits):
        self.hits = hits

    def detect(self, text):
        return self.hits


class HybridPolicyTests(unittest.TestCase):
    def test_exact_duplicates_and_conflicts_preserve_evidence(self):
        hits = [
            Detection(1, 5, "PER", "gliner-multi-v21", 0.6),
            Detection(1, 5, "PER", "presidio-spacy-fr"),
            Detection(3, 7, "ORG", "camembert-pii-fr", 0.9),
            Detection(7, 9, "LOC", "gliner-multi-v21", 0.7),
        ]
        groups = review_groups("🧾abcdefgh", hits)
        self.assertEqual([(g.start, g.end) for g in groups], [(1, 7), (7, 9)])
        self.assertEqual(groups[0].candidates[0].sources,
                         ("gliner-multi-v21", "presidio-spacy-fr"))
        self.assertEqual(groups[0].candidates[0].priority, "preferred")
        self.assertEqual(groups[0].candidates[1].priority, "review")
        self.assertEqual(groups, review_groups("🧾abcdefgh", list(reversed(hits))))

    def test_diagnostic_subset_never_replaces_full_review(self):
        hits = [Detection(0, 3, "PER", "camembert-pii-fr"),
                Detection(4, 7, "REF", "presidio-business-fr")]
        full = HybridReviewDetector([Fixed(hits)]).detect("abc xyz")
        subset = HybridReviewDetector([Fixed(hits)], preferred_only=True).detect("abc xyz")
        self.assertEqual(len(full), 2)
        self.assertEqual([h.kind for h in subset], ["REF"])

    def test_failure_is_not_empty_detection(self):
        with self.assertRaises(ValueError):
            review_groups("x", [Detection(0, 2, "PER", "gliner-multi-v21")])
        class Broken:
            def detect(self, text):
                raise RuntimeError("Unavailable.")
        with self.assertRaises(RuntimeError):
            HybridReviewDetector([Fixed([]), Broken()]).detect("x")
