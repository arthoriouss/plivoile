"""Adapter contract tests without optional NLP dependencies."""

from importlib import metadata
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from plivoile_engine.contracts import analysis_response
from plivoile_engine.nlp import EXPECTED_VERSIONS, _convert_results, installed_versions


class NlpAdapterTests(unittest.TestCase):
    def test_explicit_category_mapping_and_unicode_offsets(self):
        text = "📄 Léa Martin, Orme Fictif, Paris"
        results = [
            SimpleNamespace(entity_type="LOCATION", start=27, end=32, score=0.85),
            SimpleNamespace(entity_type="PERSON", start=2, end=12, score=0.85),
            SimpleNamespace(entity_type="ORGANIZATION", start=14, end=25, score=0.85),
        ]
        hits = _convert_results(text, results)
        self.assertEqual([(h.kind, text[h.start:h.end]) for h in hits],
                         [("PER", "Léa Martin"), ("ORG", "Orme Fictif"), ("LOC", "Paris")])
        self.assertTrue(all(hit.confidence is None for hit in hits))
        self.assertEqual(analysis_response(text, hits)["detections"][0]["start"], 3)

    def test_unknown_label_or_invalid_offsets_fail(self):
        for result in (
            SimpleNamespace(entity_type="MISC", start=0, end=3),
            SimpleNamespace(entity_type="PERSON", start=0, end=4),
        ):
            with self.assertRaises(ValueError):
                _convert_results("abc", [result])

    def test_missing_dependency_fails_without_installing(self):
        with patch("plivoile_engine.nlp.metadata.version",
                   side_effect=metadata.PackageNotFoundError("test")):
            with self.assertRaisesRegex(RuntimeError, "missing"):
                installed_versions()

    def test_unexpected_versions_fail(self):
        with patch("plivoile_engine.nlp.metadata.version", return_value="0"):
            with self.assertRaisesRegex(RuntimeError, "Unexpected"):
                installed_versions()

    def test_expected_versions_are_recorded(self):
        with patch("plivoile_engine.nlp.metadata.version",
                   side_effect=EXPECTED_VERSIONS.__getitem__):
            self.assertEqual(installed_versions(), EXPECTED_VERSIONS)
