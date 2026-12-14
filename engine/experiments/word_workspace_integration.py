import unittest

from plivoile_engine.docx_extract import extract_docx
from plivoile_engine.docx_reversible import TextEdit
from plivoile_engine.document_roundtrip import word_fixture, edited_word, ADDITION
from plivoile_engine.word_workspace import create_workspace, restore_workspace


class WordWorkspaceTests(unittest.TestCase):
    def test_exact_and_edited_restoration(self):
        text = "Mme Élodie Brume. Contrôle fictif."
        original = word_fixture(text)
        edits = (TextEdit("word/document.xml", 0, 4, 16, "Élodie Brume", "PVL_ABC12345"),)
        password = "synthetic-password-only"
        copy, envelope, report = create_workspace(original, edits, password)
        self.assertNotIn(b"Brume", envelope)
        self.assertFalse(report["matches_by_channel"])
        self.assertTrue(report["requires_review"])
        self.assertEqual(restore_workspace(envelope, copy, copy, password), original)
        result = restore_workspace(envelope, copy, edited_word(copy), password)
        self.assertEqual(extract_docx(result).paragraphs[0].text, text + ADDITION)
        for bad, baseline, edited, secret in (
            (envelope[:-1] + bytes([envelope[-1] ^ 1]), copy, copy, password),
            (envelope, copy + b"x", copy, password),
            (envelope, copy, copy, "wrong-synthetic-password"),
        ):
            with self.assertRaises(ValueError):
                restore_workspace(bad, baseline, edited, secret)

    def test_randomized_envelope(self):
        original = word_fixture("Élodie Brume")
        edits = (TextEdit("word/document.xml", 0, 0, 12, "Élodie Brume", "PVL_ABC12345"),)
        first = create_workspace(original, edits, "synthetic-password-only")[1]
        second = create_workspace(original, edits, "synthetic-password-only")[1]
        self.assertNotEqual(first, second)
