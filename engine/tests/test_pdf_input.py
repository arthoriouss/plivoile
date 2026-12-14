import unittest

from plivoile_engine.pdf_extract import MAX_BYTES, extract_pdf


class PdfInputTests(unittest.TestCase):
    def test_bad_input_rejected_without_optional_library(self):
        for data in (b"not a pdf", b"%PDF-" + b"x" * MAX_BYTES):
            with self.assertRaises(ValueError):
                extract_pdf(data)
