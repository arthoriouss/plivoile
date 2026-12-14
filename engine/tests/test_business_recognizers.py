import unittest

from plivoile_engine.business_recognizers import business_candidates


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

    def test_surrogate_rejected(self):
        with self.assertRaises(ValueError):
            business_candidates("\ud800")
