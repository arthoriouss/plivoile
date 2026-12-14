import json
from pathlib import Path
import unittest

from plivoile_engine.contracts import Detection, analysis_response
from plivoile_engine.detection import CombinedDetector, FrenchRules
from plivoile_engine.evaluation import Evaluation, evaluate


class FixedDetector:
    def __init__(self, hits):
        self.hits = hits

    def detect(self, text):
        return self.hits


class FailingDetector:
    def detect(self, text):
        raise RuntimeError("Detector unavailable.")


class DetectionTests(unittest.TestCase):
    def test_siret_does_not_duplicate_nested_siren(self):
        text = "SIRET : 123\u202f456\u202f789\u202f00001; SIREN : 123456789"
        hits = FrenchRules().detect(text)
        self.assertEqual(
            [(hit.kind, text[hit.start:hit.end]) for hit in hits],
            [("SIRET", "123\u202f456\u202f789\u202f00001"), ("SIREN", "123456789")],
        )

    def test_all_repeated_occurrences_keep_exact_offsets(self):
        text = "📄 Mme Léa Martin, Mme Léa Martin"
        hits = FrenchRules().detect(text)
        self.assertEqual([text[h.start:h.end] for h in hits], ["Léa Martin"] * 2)
        encoded = analysis_response(text, hits)["detections"]
        self.assertEqual(encoded[0]["start"], text.index("Léa") + 1)

    def test_iban_and_vat_are_candidates_without_checksum_filter(self):
        text = "IBAN : FR76 3000 6000 0112 3456 7890 189; TVA : FR12 123456789"
        hits = FrenchRules().detect(text)
        self.assertIn(("IBAN", "FR76 3000 6000 0112 3456 7890 189"),
                      [(h.kind, text[h.start:h.end]) for h in hits])
        self.assertIn(("TVA", "FR12 123456789"),
                      [(h.kind, text[h.start:h.end]) for h in hits])

    def test_composition_preserves_conflicting_candidates(self):
        hits = CombinedDetector([
            FixedDetector([Detection(0, 3, "ORG", "a")]),
            FixedDetector([Detection(0, 5, "PER", "b")]),
        ]).detect("ABCDE")
        self.assertEqual([hit.kind for hit in hits], ["PER", "ORG"])

    def test_composition_rejects_bad_offsets_and_detector_failures(self):
        with self.assertRaises(ValueError):
            CombinedDetector([])
        with self.assertRaises(ValueError):
            CombinedDetector([FixedDetector([Detection(0, 4, "PER", "a")])]).detect("abc")
        with self.assertRaises(RuntimeError):
            CombinedDetector([FrenchRules(), FailingDetector()]).detect("abc")

    def test_initial_shared_corpus(self):
        path = Path(__file__).resolve().parents[2] / "tests/corpus/fr-detection.json"
        cases = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(evaluate(FrenchRules(), cases), Evaluation(7, 1, 3))

    def test_metrics_deduplicate_value_pairs_not_occurrences(self):
        cases = [{"text": "abc abc xyz", "expected": [
            {"kind": "PER", "value": "abc"}, {"kind": "ORG", "value": "xyz"},
        ]}]
        scores = evaluate(FixedDetector([Detection(0, 3, "PER", "a"),
                                         Detection(4, 7, "PER", "a"),
                                         Detection(8, 11, "PER", "a")]), cases)
        self.assertEqual(scores, Evaluation(1, 1, 1))
        self.assertEqual((scores.precision, scores.recall), (0.5, 0.5))
        self.assertIsNone(Evaluation(0, 0, 0).precision)
        self.assertIsNone(Evaluation(0, 0, 0).recall)
