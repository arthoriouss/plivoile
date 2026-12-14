import unittest

from test_xlsx_extract import fixture
from plivoile_engine.contracts import Detection
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_review import review_workbook, reviewed_copy
from plivoile_engine.xlsx_reversible import restore_exact


class SyntheticDetector:
    def detect(self, text):
        if text == "Élodie Brume":
            return [Detection(0, len(text), "PER", "synthetic")]
        return []


class XlsxReviewTests(unittest.TestCase):
    def test_shared_hidden_cell_roundtrip(self):
        data = fixture()
        review = review_workbook(data, SyntheticDetector())
        self.assertEqual(len(review.cells), 1)
        self.assertEqual(review.cells[0].cell.sheet_state, "veryHidden")
        copy, snapshot, report = reviewed_copy(
            data, review, (("xl/worksheets/sheet1.xml", "A1"),))
        self.assertEqual(report["matches_by_channel"], {})
        self.assertTrue(report["requires_review"])
        self.assertEqual(restore_exact(copy, snapshot), data)
        self.assertTrue(any(c.value == "SUM(1,2)" for c in extract_xlsx(copy).cells))

    def test_hidden_metadata_and_stale_review(self):
        data = fixture({"docProps/core.xml": "<title>Élodie Brume</title>"})
        review = review_workbook(data, SyntheticDetector())
        selected = (("xl/worksheets/sheet1.xml", "A1"),)
        _, _, report = reviewed_copy(data, review, selected)
        self.assertTrue(report["matches_by_channel"])
        with self.assertRaises(ValueError):
            reviewed_copy(data + b"x", review, selected)
        with self.assertRaises(ValueError):
            reviewed_copy(data, review, (("xl/worksheets/sheet1.xml", "B1"),))
