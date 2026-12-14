import json
import unittest

from plivoile_engine.contracts import Detection, analysis_response


class ContractTests(unittest.TestCase):
    def test_utf16_offsets_after_non_bmp_character(self):
        text = "📄 Jean Martin"
        result = analysis_response(text, [Detection(2, 13, "PER", "fixture", 0.9)])
        self.assertEqual(result["protocol_version"], 1)
        self.assertEqual(result["offset_encoding"], "utf16")
        hit = result["detections"][0]
        self.assertEqual((hit["start"], hit["end"]), (3, 14))
        selected = text.encode("utf-16-le")[hit["start"] * 2 : hit["end"] * 2]
        self.assertEqual(selected.decode("utf-16-le"), "Jean Martin")
        self.assertNotIn("Jean Martin", json.dumps(result))

    def test_combining_characters_are_not_normalized(self):
        text = "E\u0301lodie"
        hit = analysis_response(text, [Detection(0, len(text), "PER", "fixture")])
        self.assertEqual(hit["detections"][0]["end"], 7)

    def test_invalid_offsets_and_confidence_fail(self):
        for hit in (
            Detection(-1, 1, "PER", "fixture"),
            Detection(1, 1, "PER", "fixture"),
            Detection(0, 4, "PER", "fixture"),
            Detection(True, 2, "PER", "fixture"),
            Detection(0, 2, "PER", "fixture", float("nan")),
            Detection(0, 2, "PER", "fixture", 2),
            Detection(0, 2, "invalid kind", "fixture"),
        ):
            with self.subTest(hit=hit), self.assertRaises(ValueError):
                analysis_response("abc", [hit])

    def test_unpaired_surrogate_fails(self):
        with self.assertRaises(ValueError):
            analysis_response("\ud800", [])

    def test_overlapping_candidates_are_preserved(self):
        result = analysis_response(
            "Jean Martin",
            [Detection(0, 4, "PER", "a"), Detection(0, 11, "PER", "b")],
        )
        self.assertEqual(len(result["detections"]), 2)

    def test_empty_candidates_are_not_a_privacy_certificate(self):
        self.assertEqual(analysis_response("unknown", [])["detections"], [])
