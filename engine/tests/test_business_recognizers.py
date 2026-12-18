import unittest

import sys

from plivoile_engine.business_recognizers import FrenchBusinessRules, business_candidates


class BusinessRecognizerTests(unittest.TestCase):
    def assert_candidates(self, text, expected):
        hits = business_candidates(text)
        self.assertEqual([(h.kind, text[h.start:h.end]) for h in hits], expected)
        self.assertTrue(all(h.confidence is None for h in hits))

    def test_contextual_identifiers(self):
        self.assert_candidates(
            "📄 Matricule : RH-42 ; facture : INV-834 ; dossier AB/205.",
            [("EMP", "RH-42"), ("REF", "INV-834"), ("REF", "AB/205")],
        )

    def test_birth_date_and_invalid_synthetic_nir(self):
        self.assert_candidates(
            "Née le 3 mars 1985 ; NIR : 0\u202f00\u202f00\u202f00\u202f000\u202f000\u202f00.",
            [("DOB", "3 mars 1985"), ("NIR", "0\u202f00\u202f00\u202f00\u202f000\u202f000\u202f00")],
        )

    def test_address_with_city_and_postcode(self):
        self.assert_candidates(
            "Adresse : 42 bis avenue des Brumes, 00000 Ville Inventée ; téléphone.",
            [("ADR", "42 bis avenue des Brumes, 00000 Ville Inventée")],
        )

    def test_partial_address_and_repeated_reference(self):
        self.assert_candidates(
            "7 av. des Brumes ; facture F-134 ; facture F-134",
            [("ADR", "7 av. des Brumes"), ("REF", "F-134"), ("REF", "F-134")],
        )

    def test_public_and_financial_numbers_not_detected_without_context(self):
        self.assert_candidates(
            "Clôture : 30/06/2026 ; compte 411000 ; montant 1 500 EUR ; "
            "catalogue 314159265 ; article 12 ; date de facture 01/01/2027.",
            [],
        )

    def test_explicit_payroll_labels_and_synthetic_nir(self):
        self.assert_candidates(
            "N° de sécurité sociale : 0 00 00 00 000 071 00 ; "
            "matricule de la salariée : SAL-710 ; identifiant de la salariée : ZZ-18.",
            [("NIR", "0 00 00 00 000 071 00"), ("EMP", "SAL-710"), ("EMP", "ZZ-18")],
        )
        self.assert_candidates(
            "NIR fictif : 0 00 00 00 000 072 00 ; matricule de simulation : RH-72.",
            [("NIR", "0 00 00 00 000 072 00"), ("EMP", "RH-72")],
        )

    def test_explicit_business_document_references(self):
        self.assert_candidates(
            "Feuille de travail CAC-71 ; lettre de mission LM-71 ; "
            "mandat de représentation MP-72 ; libellé VIR-71.",
            [("REF", "CAC-71"), ("REF", "LM-71"), ("REF", "MP-72"), ("REF", "VIR-71")],
        )
        self.assert_candidates(
            "Lettre de mission renouvelée ; libellé public ; libellé 450 EUR ; "
            "matricule de la salariée absent ; numéro de compte 401000.",
            [],
        )

    def test_accounting_vocabulary_is_not_a_reference(self):
        # Years, periods, VAT codes, FEC exports and amounts after a label.
        self.assert_candidates(
            "Lettre de mission 2024 ; lettre de mission 2024-2025 ; dossier 2024 ; "
            "libellé : 2024T4 ; libellé T4-2024 ; libellé : TVA20 ; libellé : FEC2024 ; "
            "libellé 450EUR ; facture 1200HT.",
            [],
        )

    def test_payment_description_labels_and_dated_references(self):
        self.assert_candidates(
            "Libellé du virement : LOYER-03 ; libellé de l’opération : PRLV-88 ; "
            "dossier 2024-118 ; facture F2024-001.",
            [("REF", "LOYER-03"), ("REF", "PRLV-88"), ("REF", "2024-118"), ("REF", "F2024-001")],
        )

    def test_shipped_detector_is_the_bare_rules(self):
        text = "Matricule RH-42 ; facture INV-834 ; née le 3 mars 1985 ; 7 av. des Brumes"
        hits = FrenchBusinessRules().detect(text)
        self.assertEqual(hits, business_candidates(text))
        self.assertEqual({h.kind for h in hits}, {"EMP", "REF", "DOB", "ADR"})
        self.assertTrue(all(h.detector == "presidio-business-fr" for h in hits))
        self.assertEqual(FrenchBusinessRules().detect(""), [])
        for name in ("spacy", "presidio_analyzer"):
            self.assertNotIn(name, sys.modules)

    def test_surrogate_rejected(self):
        with self.assertRaises(ValueError):
            business_candidates("\ud800")
