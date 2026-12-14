import unittest

from plivoile_engine.camembert_detector import convert_entities


def entity(text, value, label):
    start = text.index(value)
    return {"start": start, "end": start + len(value), "entity_group": label, "score": 0.8}


class CamembertTests(unittest.TestCase):
    def test_name_components_and_unicode_offsets(self):
        text = "🧾 Élodie Brumelune ; 100 EUR"
        hits = convert_entities(text, [
            entity(text, "Élodie", "PRENOM_PERSONNE"),
            entity(text, "Brumelune", "NOM_PERSONNE"),
            entity(text, "100", "AMOUNT"),
        ])
        self.assertEqual([(h.kind, text[h.start:h.end]) for h in hits],
                         [("PER", "Élodie Brumelune")])

    def test_address_components_and_standalone_location(self):
        text = "8 rue des Nuages, Cité Inventée ; Lyon"
        hits = convert_entities(text, [
            entity(text, "8", "NUMERO_VOIE"),
            entity(text, "rue des Nuages", "NOM_VOIE"),
            entity(text, "Cité Inventée", "VILLE"),
            entity(text, "Lyon", "VILLE"),
        ])
        self.assertEqual([(h.kind, text[h.start:h.end]) for h in hits],
                         [("ADR", "8 rue des Nuages, Cité Inventée"), ("LOC", "Lyon")])

    def test_names_separated_by_newline_not_merged(self):
        text = "Élodie\nBrumelune"
        hits = convert_entities(text, [
            entity(text, "Élodie", "PRENOM_PERSONNE"),
            entity(text, "Brumelune", "NOM_PERSONNE"),
        ])
        self.assertEqual(len(hits), 2)

    def test_bad_offsets_and_labels_fail(self):
        for raw in ({"start": 0, "end": 99, "entity_group": "EMAIL", "score": 0.9},
                    {"start": 0, "end": 1, "entity_group": "UNKNOWN", "score": 0.9}):
            with self.assertRaises(ValueError):
                convert_entities("x", [raw])
