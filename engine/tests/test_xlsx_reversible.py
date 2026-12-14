import unittest

from test_xlsx_extract import fixture
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_reversible import CellEdit, pseudonymize_inline_cells, restore_exact


class XlsxReversibleTests(unittest.TestCase):
    def test_roundtrip_hidden_sheet_and_formula_preserved(self):
        original = fixture()
        edit = CellEdit("xl/worksheets/sheet1.xml", "C1", "🧾", "PVL_ABC12345")
        copy, snapshot = pseudonymize_inline_cells(original, (edit,))
        cells = extract_xlsx(copy).cells
        self.assertIn(("C1", "PVL_ABC12345"), [(c.address, c.value) for c in cells])
        self.assertIn(("B1", "SUM(1,2)"), [(c.address, c.value) for c in cells])
        self.assertEqual(restore_exact(copy, snapshot), original)
        with self.assertRaises(ValueError):
            restore_exact(copy + b"x", snapshot)

    def test_shared_formula_stale_and_duplicate_edits_rejected(self):
        original = fixture()
        part = "xl/worksheets/sheet1.xml"
        for edit in (CellEdit(part, "A1", "Élodie Brume", "PVL_ABC12345"),
                     CellEdit(part, "B1", "3", "PVL_ABC12345"),
                     CellEdit(part, "C1", "stale", "PVL_ABC12345")):
            with self.assertRaises(ValueError):
                pseudonymize_inline_cells(original, (edit,))
        edit = CellEdit(part, "C1", "🧾", "PVL_ABC12345")
        with self.assertRaises(ValueError):
            pseudonymize_inline_cells(original, (edit, edit))
