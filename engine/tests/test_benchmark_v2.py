import unicodedata
import unittest

from plivoile_engine.benchmark import benchmark, select_cases
from plivoile_engine.benchmark_corpus import corpus as v1_corpus
from plivoile_engine.benchmark_corpus_v2 import CORPUS_VERSION, SUITES, corpus
from plivoile_engine.detection import FrenchRules


class BenchmarkV2Tests(unittest.TestCase):
    def test_core_distribution(self):
        cases = corpus()
        self.assertEqual(len(cases), 64)
        self.assertEqual(len({c.id for c in cases}), 64)
        self.assertEqual(len({c.text for c in cases}), 64)
        self.assertFalse({c.text for c in cases} & {c.text for c in v1_corpus()})
        for split in ("dev", "holdout"):
            selected = [c for c in cases if c.split == split]
            self.assertEqual(len(selected), 32)
            self.assertEqual(sum(not c.expected for c in selected), 4)
            self.assertEqual(len({c.domain for c in selected}), 8)
            self.assertEqual(len({(c.domain, c.difficulty) for c in selected}), 32)
            self.assertEqual(
                {kind for c in selected for _, _, kind in c.expected},
                {"PER", "ORG", "ADR", "EMAIL", "TEL", "IBAN", "TVA",
                 "SIREN", "SIRET", "REF", "EMP", "LOC", "DOB", "NIR"},
            )

    def test_derived_suites_keep_split_and_exact_gold(self):
        transforms = {
            "unicode": lambda value: unicodedata.normalize("NFD", value),
            "uppercase": str.upper,
            "spacing": lambda value: value.replace(" ", "\u202f"),
            "long-context": lambda value: value,
        }
        originals = corpus()
        all_ids = {c.id for c in originals}
        for suite, transform in transforms.items():
            variants = corpus(suite)
            self.assertEqual(len(variants), 64)
            for original, variant in zip(originals, variants):
                self.assertEqual(variant.id, f"{original.id}:{suite}")
                self.assertNotIn(variant.id, all_ids)
                all_ids.add(variant.id)
                self.assertEqual((variant.split, variant.domain, variant.difficulty),
                                 (original.split, original.domain, original.difficulty))
                self.assertNotEqual(original.text, variant.text)
                expected = [(kind, transform(original.text[start:end]))
                            for start, end, kind in original.expected]
                actual = [(kind, variant.text[start:end])
                          for start, end, kind in variant.expected]
                self.assertEqual(actual, expected)
                if suite == "long-context":
                    self.assertGreater(len(variant.text), 4000)
        self.assertEqual(len(all_ids), 320)

    def test_select_cases_and_historical_defaults(self):
        version, cases = select_cases("v1", "holdout")
        self.assertEqual(version, "fr-synthetic-v1")
        self.assertEqual(len(cases), 24)
        report = benchmark(FrenchRules(), cases)
        self.assertEqual(report["corpus_version"], version)
        self.assertEqual((report["exact"]["tp"], report["exact"]["fp"], report["exact"]["fn"]),
                         (15, 3, 17))
        for suite in SUITES:
            version, cases = select_cases("v2", "holdout", suite)
            self.assertEqual(version, CORPUS_VERSION)
            self.assertEqual(len(cases), 32)
            report = benchmark(FrenchRules(), cases, corpus_version=version)
            self.assertEqual(report["corpus_version"], CORPUS_VERSION)
            self.assertEqual(report["gold_occurrences"], sum(len(c.expected) for c in cases))
            self.assertEqual(report["coverage"]["negative_documents"], 4)

    def test_invalid_selection_fails(self):
        for args in (("v1", "holdout", "unicode"), ("unknown", "dev", "core"),
                     ("v2", "invalid", "core"), ("v2", "dev", "invalid")):
            with self.assertRaises(ValueError):
                select_cases(*args)
