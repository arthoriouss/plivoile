import unittest

from test_docx_reversible import plain_fixture
from plivoile_engine.docx_extract import extract_docx
from plivoile_engine.docx_reversible import TextEdit, pseudonymize_runs
from plivoile_engine.docx_edited_restore import restore_edited_copy
from io import BytesIO
from zipfile import ZipFile


def edit_copy(data, old, new):
    output = BytesIO()
    with ZipFile(BytesIO(data)) as source, ZipFile(output, "w") as target:
        for info in source.infolist():
            raw = source.read(info.filename)
            if info.filename == "word/document.xml":
                raw = raw.replace(old.encode(), new.encode())
            target.writestr(info, raw)
    return output.getvalue()


class EditedRestoreTests(unittest.TestCase):
    def setUp(self):
        self.original = plain_fixture()
        self.edits = (TextEdit("word/document.xml", 0, 2, 14,
                               "Élodie Brume", "PVL_ABC12345"),)
        self.base, self.snapshot = pseudonymize_runs(self.original, self.edits)

    def test_preserves_new_text(self):
        modified = edit_copy(self.base, "REF-123", "Référence vérifiée")
        restored = restore_edited_copy(self.base, modified, self.snapshot, self.edits)
        paragraphs = [p.text for p in extract_docx(restored).paragraphs
                      if p.part == "word/document.xml"]
        self.assertEqual(paragraphs, ["🧾 Élodie Brume ; Référence vérifiée"])

    def test_rejects_missing_unknown_duplicate_and_partial_tokens(self):
        for value in ("", "PVL_DEF67890", "PVL_ABC12345 PVL_ABC12345", "PVL_ABC"):
            modified = edit_copy(self.base, "PVL_ABC12345", value)
            with self.assertRaises(ValueError):
                restore_edited_copy(self.base, modified, self.snapshot, self.edits)
