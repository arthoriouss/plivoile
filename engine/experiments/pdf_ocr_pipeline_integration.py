from pathlib import Path
import unittest

from pdf_integration import fixture
from plivoile_engine.business_recognizers import business_candidates
from plivoile_engine.ocr_pilot import TesseractLocal
from plivoile_engine.pdf_ocr_pipeline import audit_copy, create_reviewed_copy, review_pdf


class Business:
    detect = staticmethod(business_candidates)


class PdfOcrIntegration(unittest.TestCase):
    def test_synthetic_review_mask_and_second_ocr(self):
        source = fixture()
        ocr = TesseractLocal(Path("/usr/bin/tesseract"))
        review = review_pdf(source, ocr, Business())
        self.assertEqual(review.ocr_pages, 2)
        self.assertGreaterEqual(review.native_candidates, 1)
        self.assertGreaterEqual(review.ocr_candidates, 1)
        self.assertTrue(review.proposals)
        before = audit_copy(source, ("TEST-123",), ocr)
        self.assertGreaterEqual(before["ocr_value_matches"], 1)
        copy = create_reviewed_copy(source, review, tuple(range(len(review.proposals))))
        after = audit_copy(copy, ("TEST-123",), ocr)
        self.assertEqual(after["parsed"]["matches"], [])
        self.assertEqual(after["ocr_value_matches"], 0)
        self.assertTrue(after["requires_review"])
        self.assertFalse(after["complete_inspection"])
        with self.assertRaises(ValueError):
            create_reviewed_copy(source, review, (999,))
