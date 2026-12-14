import re
import unittest
import warnings

from plivoile_engine.gliner_detector import detect_windows, windows


def splitter(text):
    return ((m.group(), m.start(), m.end()) for m in re.finditer(r"\S+", text))


class FakeModel:
    class data_processor:
        words_splitter = staticmethod(splitter)

    def predict_entities(self, text, labels, threshold):
        return [{"start": m.start(), "end": m.end(), "text": m.group(),
                 "label": "person", "score": 0.8}
                for m in re.finditer("Élodie", text)]


class GLiNERTests(unittest.TestCase):
    def test_windows_cover_tail_and_overlap(self):
        text = "  " + "mot " * 200 + "Élodie "
        spans = list(windows(text, splitter))
        self.assertEqual(spans[0][0], 0)
        self.assertEqual(spans[-1][1], len(text))
        self.assertTrue(all(b[0] < a[1] for a, b in zip(spans, spans[1:])))

    def test_unicode_and_deduplication(self):
        text = "🧾 " + "mot " * 80 + "Élodie " + "mot " * 150 + "Élodie"
        hits = detect_windows(FakeModel(), text)
        self.assertEqual(len(hits), 2)
        self.assertEqual([h.start for h in hits], [m.start() for m in re.finditer("Élodie", text)])
        self.assertTrue(all(text[h.start:h.end] == "Élodie" for h in hits))

    def test_invalid_span_rejected(self):
        class Bad(FakeModel):
            def predict_entities(self, *args, **kwargs):
                return [{"start": 0, "end": 1, "text": "wrong", "label": "person", "score": 0.9}]
        with self.assertRaises(ValueError):
            detect_windows(Bad(), "x")

    def test_truncation_warning_rejected(self):
        class Truncated(FakeModel):
            def predict_entities(self, *args, **kwargs):
                warnings.warn("Input truncated")
                return []
        with self.assertRaises(UserWarning):
            detect_windows(Truncated(), "x")
