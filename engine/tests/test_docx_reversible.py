import unittest

from test_docx_extract import fixture
from plivoile_engine.docx_extract import extract_docx
from plivoile_engine.docx_reversible import TextEdit, pseudonymize_runs, restore_exact


def plain_fixture():
    return fixture({"word/document.xml": (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body><w:p><w:r><w:t>🧾 Élodie </w:t></w:r>'
        '<w:r><w:rPr><w:b/></w:rPr><w:t>Brume ; REF-123</w:t></w:r>'
        '</w:p></w:body></w:document>')})


class DocxReversibleTests(unittest.TestCase):
    def test_multiple_edits_across_runs_and_exact_restore(self):
        original = plain_fixture()
        text = "🧾 Élodie Brume ; REF-123"
        first, second = "Élodie Brume", "REF-123"
        edits = tuple(TextEdit("word/document.xml", 0, text.index(value),
                               text.index(value) + len(value), value, token)
                      for value, token in ((first, "PVL_ABC12345"), (second, "PVL_DEF67890")))
        copy, snapshot = pseudonymize_runs(original, edits)
        result = [p.text for p in extract_docx(copy).paragraphs if p.part == "word/document.xml"]
        self.assertEqual(result, ["🧾 PVL_ABC12345 ; PVL_DEF67890"])
        self.assertEqual(restore_exact(copy, snapshot), original)
        with self.assertRaises(ValueError):
            restore_exact(copy + b"x", snapshot)

    def test_unsupported_runs_and_stale_offsets_rejected(self):
        edit = TextEdit("word/document.xml", 0, 0, 6, "Élodie", "PVL_ABC12345")
        with self.assertRaises(ValueError):
            pseudonymize_runs(fixture(), (edit,))
        with self.assertRaises(ValueError):
            pseudonymize_runs(plain_fixture(), (edit,))
