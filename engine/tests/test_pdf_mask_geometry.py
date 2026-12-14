import unittest

from plivoile_engine.pdf_raster_redaction import Mask, pixel_bounds


class MaskGeometryTests(unittest.TestCase):
    def test_round_outward_and_reject_invalid_geometry(self):
        self.assertEqual(pixel_bounds(Mask(1, 1.1, 2.2, 4.1, 5.2), 20, 20),
                         (2, 4, 9, 11))
        for mask in (Mask(1, -1, 0, 5, 5), Mask(1, 1, 1, 21, 21),
                     Mask(1, 1, 1, 1, 2), Mask(1, 1, 1, float("nan"), 2)):
            with self.assertRaises(ValueError):
                pixel_bounds(mask, 20, 20)
