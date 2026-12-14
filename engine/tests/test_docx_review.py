import unittest

from plivoile_engine.contracts import Detection
from plivoile_engine.document_roundtrip import word_fixture
from plivoile_engine.docx_extract import extract_docx
from plivoile_engine.docx_review import review_word, reviewed_copy
from plivoile_engine.docx_reversible import restore_exact


class Detector:
    def detect(self, text):
        start = text.index("Élodie Brume")
        return [Detection(start, start + 12, "PER", "synthetic-a"),
                Detection(start, start + 12, "PER", "synthetic-b"),
                Detection(start, start + 6, "PER", "synthetic-c")]


class WordReviewTests(unittest.TestCase):
    def test_explicit_selection_and_restoration(self):
        data = word_fixture("🧾 Élodie Brume, contrôle.")
        review = review_word(data, Detector())
        self.assertEqual(len(review.candidates), 3)
        copy, snapshot, report = reviewed_copy(data, review, (0, 1))
        self.assertNotIn("Élodie", extract_docx(copy).paragraphs[0].text)
        self.assertTrue(report["requires_review"])
        self.assertEqual(restore_exact(copy, snapshot), data)
        for selection in ((0, 2), (True,), (0, 0), ()):
            with self.assertRaises(ValueError):
                reviewed_copy(data, review, selection)
        with self.assertRaises(ValueError):
            reviewed_copy(data + b"x", review, (0,))
