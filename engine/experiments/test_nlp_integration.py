"""Real-model smoke tests, run only in the experimental NLP environment."""

import unittest
from unittest.mock import patch

from plivoile_engine.benchmark import benchmark
from plivoile_engine.benchmark_corpus import corpus
from plivoile_engine.contracts import analysis_response
from plivoile_engine.detection import CombinedDetector, FrenchRules
from plivoile_engine.nlp import PresidioFrenchDetector


class NlpIntegrationTests(unittest.TestCase):
    def test_missing_model_does_not_trigger_download(self):
        with patch("spacy.util.is_package", return_value=False), patch(
            "spacy.cli.download", side_effect=AssertionError("Unexpected download.")
        ) as download:
            with self.assertRaisesRegex(RuntimeError, "not installed locally"):
                PresidioFrenchDetector()
            download.assert_not_called()

    def test_real_model_and_hybrid_on_synthetic_corpus(self):
        # Python-level network guard for this smoke test, not an OS sandbox.
        with patch("spacy.cli.download", side_effect=AssertionError("Unexpected download.")), patch(
            "socket.socket.connect", side_effect=AssertionError("Unexpected network connection.")
        ), patch("socket.socket.connect_ex", side_effect=AssertionError("Unexpected network connection.")):
            detector = PresidioFrenchDetector()
            text = "📄 Mme Léa Martin travaille à Paris."
            hits = detector.detect(text)
            analysis_response(text, hits)
            self.assertTrue(all(hit.kind in {"PER", "ORG", "LOC"} for hit in hits))
            self.assertTrue(all(hit.confidence is None for hit in hits))
            cases = [case for case in corpus() if case.split == "dev"]
            nlp_report = benchmark(detector, cases)
            self.assertGreater(nlp_report["exact"]["tp"], 0)
            rules_report = benchmark(FrenchRules(), cases)
            hybrid_report = benchmark(CombinedDetector([FrenchRules(), detector]), cases)
            self.assertGreaterEqual(
                hybrid_report["coverage"]["fully_covered_occurrences"],
                rules_report["coverage"]["fully_covered_occurrences"],
            )

    def test_custom_registry_and_baseline_are_independent(self):
        from plivoile_engine.business_recognizers import business_candidates

        with patch("socket.socket.connect", side_effect=AssertionError("Unexpected network.")), patch(
            "socket.socket.connect_ex", side_effect=AssertionError("Unexpected network.")
        ):
            baseline = PresidioFrenchDetector()
            text = "📄 Matricule RH-42 ; facture INV-834 ; née le 3 mars 1985."
            before = baseline.detect(text)
            custom = baseline.business_detector()
            actual = custom.detect(text)
            self.assertEqual(actual, business_candidates(text))
            self.assertEqual({hit.kind for hit in actual}, {"EMP", "REF", "DOB"})
            self.assertEqual(baseline.detect(text), before)

    def test_bare_rules_match_presidio_wrapper_on_synthetic_corpora(self):
        # The shipped engine calls the rules directly; Presidio only wrapped them.
        from plivoile_engine import benchmark_corpus_v2
        from plivoile_engine.business_recognizers import FrenchBusinessRules

        wrapped = PresidioFrenchDetector().business_detector()
        texts = [case.text for case in corpus()]
        texts += [case.text for case in benchmark_corpus_v2.corpus("core")]
        for text in texts:
            self.assertEqual(
                {(h.start, h.end, h.kind) for h in FrenchBusinessRules().detect(text)},
                {(h.start, h.end, h.kind) for h in wrapped.detect(text)},
            )
