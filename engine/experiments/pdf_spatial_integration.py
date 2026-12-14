import io
import unittest

from pypdf import PdfReader, PdfWriter

from pdf_integration import fixture
from plivoile_engine.pdf_spatial import residual_locations, word_boxes


class SpatialPdfTests(unittest.TestCase):
    def test_native_coordinates(self):
        boxes = word_boxes(fixture())
        self.assertIn("Facture", [box.text for box in boxes])
        self.assertTrue(all(box.page == 1 and 0 <= box.x0 < box.x1 <= 200
                            and 0 <= box.top < box.bottom <= 200 for box in boxes))

    def test_residual_text_and_metadata_are_not_approval(self):
        reader = PdfReader(io.BytesIO(fixture()))
        writer = PdfWriter()
        writer.append_pages_from_reader(reader)
        writer.add_metadata({"/Title": "Élodie Brume"})
        stream = io.BytesIO()
        writer.write(stream)
        report = residual_locations(stream.getvalue(), ("test-123", "ÉLODIE BRUME"))
        self.assertEqual({match["channel"] for match in report["matches"]},
                         {"page-text", "metadata"})
        self.assertNotIn("Élodie", str(report))
        self.assertTrue(report["requires_review"])
        self.assertFalse(report["complete_inspection"])
        no_match = residual_locations(stream.getvalue(), ("unmatched value",))
        self.assertEqual(no_match["matches"], [])
        self.assertTrue(no_match["requires_review"])
