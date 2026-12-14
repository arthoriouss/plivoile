import unittest

from plivoile_engine.detection import FrenchRules
from plivoile_engine.document_roundtrip import excel_fixture
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_review import review_workbook
from plivoile_engine.xlsx_workspace import create_workspace, restore_workspace


class WorkbookWorkspaceTests(unittest.TestCase):
    def test_exact_restore_and_authentication(self):
        original = excel_fixture("test@example.invalid", None)
        review = review_workbook(original, FrenchRules())
        selection = (("xl/worksheets/sheet1.xml", "A1"),)
        password = "synthetic-password-only"
        copy, envelope, report = create_workspace(original, review, selection, password)
        self.assertNotEqual(copy, original)
        self.assertTrue(report["requires_review"])
        self.assertFalse(report["matches_by_channel"])
        self.assertTrue(any(c.value == "SUM(1,2)" for c in extract_xlsx(copy).cells))
        self.assertEqual(restore_workspace(envelope, copy, password), original)
        for bundle, workbook, secret in (
            (envelope[:-1] + bytes([envelope[-1] ^ 1]), copy, password),
            (envelope, copy + b"x", password),
            (envelope, copy, "wrong-synthetic-password"),
        ):
            with self.assertRaises(ValueError):
                restore_workspace(bundle, workbook, secret)
        _, other, _ = create_workspace(original, review, selection, password)
        self.assertNotEqual(envelope, other)

    def test_hidden_metadata_remains_reported(self):
        original = excel_fixture("test@example.invalid", "test@example.invalid")
        review = review_workbook(original, FrenchRules())
        _, _, report = create_workspace(original, review,
            (("xl/worksheets/sheet1.xml", "A1"),), "synthetic-password-only")
        self.assertTrue(report["matches_by_channel"])
        self.assertTrue(report["requires_review"])
