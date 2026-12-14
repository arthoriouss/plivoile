import unittest
from io import BytesIO
from zipfile import ZipFile

from test_docx_extract import fixture
from plivoile_engine.docx_extract import extract_docx
from plivoile_engine.docx_reversible import TextEdit, pseudonymize_runs, restore_exact
from plivoile_engine.ooxml_xml import declarations


def plain_fixture():
    return fixture({"word/document.xml": (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body><w:p><w:r><w:t>🧾 Élodie </w:t></w:r>'
        '<w:r><w:rPr><w:b/></w:rPr><w:t>Brume ; REF-123</w:t></w:r>'
        '</w:p></w:body></w:document>')})


class DocxReversibleTests(unittest.TestCase):
    def test_word_namespaces_survive_the_copy(self):
        # Word declares w14/w15 only for mc:Ignorable; dropping them corrupts the file.
        original = fixture({"word/document.xml": (
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
            'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" '
            'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" '
            'mc:Ignorable="w14 w15"><w:body><w:p w14:paraId="1A2B3C4D">'
            '<w:r><w:t>Élodie Brume</w:t></w:r></w:p></w:body></w:document>')})
        copy, _ = pseudonymize_runs(original, (
            TextEdit("word/document.xml", 0, 0, 12, "Élodie Brume", "PVL_ABC12345"),))
        with ZipFile(BytesIO(copy)) as archive:
            raw = archive.read("word/document.xml")
        self.assertTrue({"w", "mc", "w14", "w15"} <= set(declarations(raw)))
        self.assertIn(b"<w:document", raw)
        self.assertIn(b'w14:paraId="1A2B3C4D"', raw)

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
