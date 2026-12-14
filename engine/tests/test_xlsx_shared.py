import unittest

from test_xlsx_extract import fixture
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_reversible import restore_exact
from plivoile_engine.xlsx_shared import SharedEdit, pseudonymize_shared_strings


class SharedStringTests(unittest.TestCase):
    def test_rich_shared_string_exact_restore(self):
        original = fixture()
        edit = SharedEdit(0, "Élodie Brume", "PVL_ABC12345",
                          (("xl/worksheets/sheet1.xml", "A1"),))
        copy, snapshot = pseudonymize_shared_strings(original, (edit,))
        self.assertIn(("A1", "PVL_ABC12345"),
                      [(cell.address, cell.value) for cell in extract_xlsx(copy).cells])
        self.assertEqual(restore_exact(copy, snapshot), original)

    def test_unacknowledged_reference_rejected(self):
        original = fixture({"xl/worksheets/sheet2.xml":
                            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="A2" t="s"><v>0</v></c></row></sheetData></worksheet>'})
        edit = SharedEdit(0, "Élodie Brume", "PVL_ABC12345",
                          (("xl/worksheets/sheet1.xml", "A1"),))
        with self.assertRaises(ValueError):
            pseudonymize_shared_strings(original, (edit,))

    def test_wrong_expected_text_rejected(self):
        edit = SharedEdit(0, "Stale", "PVL_ABC12345",
                          (("xl/worksheets/sheet1.xml", "A1"),))
        with self.assertRaises(ValueError):
            pseudonymize_shared_strings(fixture(), (edit,))
