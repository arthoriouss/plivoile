import unittest

from plivoile_engine.business_recognizers import business_candidates
from plivoile_engine.ocr_pilot import Region
from plivoile_engine.pdf_ocr_pipeline import candidate_masks
from plivoile_engine.pdf_raster_redaction import Mask


class Business:
    detect = staticmethod(business_candidates)


class PdfOcrTests(unittest.TestCase):
    def test_mask_intersecting_regions_only(self):
        regions = (
            Region("Facture", ((10, 10), (80, 10), (80, 30), (10, 30)), 0.9),
            Region("TEST-123", ((90, 10), (190, 10), (190, 30), (90, 30)), 0.9),
        )
        _, masks, count = candidate_masks(regions, 100, 100, 1, Business())
        self.assertEqual(count, 1)
        self.assertEqual(masks, (Mask(1, 44, 4, 96, 16),))
