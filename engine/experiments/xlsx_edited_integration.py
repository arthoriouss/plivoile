import unittest
from io import BytesIO
from zipfile import ZipFile

from plivoile_engine.detection import FrenchRules
from plivoile_engine.document_roundtrip import excel_fixture
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_review import review_workbook
from plivoile_engine.xlsx_workspace import create_workspace
from plivoile_engine.xlsx_edited_restore import restore_edited_workspace


def changed(data, old, new):
    output = BytesIO()
    with ZipFile(BytesIO(data)) as archive, ZipFile(output, "w") as target:
        for info in archive.infolist():
            raw = archive.read(info.filename)
            if info.filename == "xl/worksheets/sheet1.xml":
                raw = raw.replace(old, new)
            target.writestr(info, raw)
    return output.getvalue()


class EditedWorkbookTests(unittest.TestCase):
    def test_exact_location_restore_and_rejection(self):
        original = excel_fixture("test@example.invalid", None)
        password = "synthetic-password-only"
        copy, envelope, _ = create_workspace(
            original, review_workbook(original, FrenchRules()),
            (("xl/worksheets/sheet1.xml", "A1"),), password)
        token = next(c.value for c in extract_xlsx(copy).cells if c.address == "A1")
        edited = changed(copy, b"SUM(1,2)", b"SUM(2,3)")
        restored = restore_edited_workspace(envelope, copy, edited, password)
        self.assertTrue(any(c.value == "SUM(2,3)" for c in extract_xlsx(restored).cells))
        self.assertTrue(any(c.value == "test@example.invalid" for c in extract_xlsx(restored).cells))
        self.assertEqual(restore_edited_workspace(envelope, copy, copy, password), original)
        for bad in (changed(copy, token.encode(), b"modified"),
                    changed(copy, b"SUM(1,2)", token.encode()),
                    changed(copy, b'r="A1"', b'r="C1"')):
            with self.assertRaises(ValueError):
                restore_edited_workspace(envelope, copy, bad, password)
        with self.assertRaises(ValueError):
            restore_edited_workspace(envelope, copy, edited, "wrong-synthetic-password")
