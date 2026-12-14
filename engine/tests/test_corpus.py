import json
from pathlib import Path
import unittest


class CorpusTests(unittest.TestCase):
    def test_corpus_annotations_are_present_and_unique(self):
        path = Path(__file__).resolve().parents[2] / "tests/corpus/fr-detection.json"
        cases = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(len(cases), 12)
        self.assertEqual(len({case["id"] for case in cases}), len(cases))
        for case in cases:
            with self.subTest(case=case["id"]):
                keys = {(entity["value"], entity["kind"]) for entity in case["expected"]}
                self.assertEqual(len(keys), len(case["expected"]))
                for entity in case["expected"]:
                    self.assertTrue(entity["value"])
                    self.assertIn(entity["value"], case["text"])
