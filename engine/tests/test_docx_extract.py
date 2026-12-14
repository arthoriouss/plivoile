import io
import unittest
from zipfile import ZipFile

from plivoile_engine.docx_extract import extract_docx


def fixture(extra=None):
    ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    parts = {
        "word/document.xml": f'<w:document {ns}><w:body><w:p><w:r><w:t>Élodie </w:t></w:r><w:r><w:t>Brume</w:t><w:tab/><w:t>🧾</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>REF-123</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:del><w:r><w:delText>Ancien nom</w:delText></w:r></w:del></w:p></w:body></w:document>',
        "word/header1.xml": f'<w:hdr {ns}><w:p><w:r><w:t>Entête fictive</w:t></w:r></w:p></w:hdr>',
        "word/comments.xml": f'<w:comments {ns}><w:comment><w:p><w:r><w:t>Note fictive</w:t></w:r></w:p></w:comment></w:comments>',
        "word/_rels/document.xml.rels": "<Relationships/>",
    }
    parts.update(extra or {})
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        for path, content in parts.items():
            archive.writestr(path, content)
    return stream.getvalue()


class DocxTests(unittest.TestCase):
    def test_runs_tables_deleted_text_and_secondary_parts(self):
        result = extract_docx(fixture())
        self.assertEqual([p.text for p in result.paragraphs],
                         ["Note fictive", "Élodie Brume\t🧾", "REF-123",
                          "Ancien nom", "Entête fictive"])
        self.assertIn("word/_rels/document.xml.rels", result.uninspected_parts)

    def test_rejects_dtd_and_traversal(self):
        for extra in ({"../outside": "x"}, {"word/document.xml": "<!DOCTYPE x><x/>"}):
            with self.assertRaises(ValueError):
                extract_docx(fixture(extra))
