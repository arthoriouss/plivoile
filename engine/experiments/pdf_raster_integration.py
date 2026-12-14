import hashlib
import unittest

import pypdfium2 as pdfium

from pdf_integration import fixture
from plivoile_engine.pdf_raster_redaction import Mask, raster_copy
from plivoile_engine.pdf_spatial import residual_locations


class RasterPdfTests(unittest.TestCase):
    def test_new_raster_copy_has_no_source_text_layer_and_masked_pixels(self):
        source = fixture()
        digest = hashlib.sha256(source).hexdigest()
        masks = (Mask(1, 5, 75, 160, 115),)
        copy = raster_copy(source, digest, masks)
        self.assertNotEqual(source, copy)
        self.assertNotIn(b"TEST-123", copy)
        report = residual_locations(copy, ("TEST-123",))
        self.assertEqual(report["matches"], [])
        self.assertTrue(report["requires_review"])
        document = pdfium.PdfDocument(copy)
        try:
            page = document[0]
            try:
                bitmap = page.render(scale=2)
                try:
                    image = bitmap.to_pil().convert("RGB")
                    self.assertEqual(image.getpixel((40, 180)), (0, 0, 0))
                    self.assertEqual(image.getpixel((380, 380)), (255, 255, 255))
                finally:
                    bitmap.close()
            finally:
                page.close()
        finally:
            document.close()

    def test_stale_plan_refused(self):
        with self.assertRaises(ValueError):
            raster_copy(fixture(), "0" * 64, (Mask(1, 0, 0, 10, 10),))
