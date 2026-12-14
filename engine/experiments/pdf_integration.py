import io
import unittest

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from plivoile_engine.pdf_extract import extract_pdf


def fixture(encrypted=False):
    writer = PdfWriter()
    page = writer.add_blank_page(width=200, height=200)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
    })
    contents = DecodedStreamObject()
    contents.set_data(b"BT /F1 12 Tf 10 100 Td (Facture TEST-123) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(contents)
    writer.add_blank_page(width=200, height=200)
    if encrypted:
        writer.encrypt("synthetic-test")
    stream = io.BytesIO()
    writer.write(stream)
    return stream.getvalue()


class PdfExtractionTests(unittest.TestCase):
    def test_text_page_and_blank_review(self):
        pages = extract_pdf(fixture())
        self.assertEqual(len(pages), 2)
        self.assertIn("Facture TEST-123", pages[0].text)
        self.assertFalse(pages[0].needs_ocr_review)
        self.assertTrue(pages[1].needs_ocr_review)

    def test_encrypted_rejected(self):
        with self.assertRaises(ValueError):
            extract_pdf(fixture(encrypted=True))
