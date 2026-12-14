import unittest

from plivoile_engine.ocr_pilot import error_rates, paddle_regions


class OcrTests(unittest.TestCase):
    def test_metrics_and_whitespace(self):
        self.assertEqual(error_rates("Élodie\nBrume", "Élodie Brume"), {"cer": 0, "wer": 0})
        self.assertEqual(error_rates("abc", "ab"), {"cer": 1/3, "wer": 1})

    def test_polygons_and_parallel_arrays(self):
        data = {"rec_texts": ["abc"], "rec_polys": [[(1,1),(9,1),(9,9),(1,9)]], "rec_scores": [0.8]}
        self.assertEqual(paddle_regions(data, 10, 10)[0].text, "abc")
        with self.assertRaises(ValueError):
            paddle_regions(data, 5, 5)
        data["rec_scores"] = []
        with self.assertRaises(ValueError):
            paddle_regions(data, 10, 10)
