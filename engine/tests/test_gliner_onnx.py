import importlib.util
import unittest

from plivoile_engine.gliner_detector import detect_windows
from plivoile_engine.gliner_onnx import NativeGliner, overlaps, split_words, word_mask

HAS_NUMPY = importlib.util.find_spec("numpy") is not None


class NativeGlinerTests(unittest.TestCase):
    def test_words_match_gliner_whitespace_splitter(self):
        text = "Mme Élodie Brume-Vasseur, n° 12_b !"
        self.assertEqual([w for w, _, _ in split_words(text)],
                         ["Mme", "Élodie", "Brume-Vasseur", ",", "n", "°", "12_b", "!"])
        self.assertTrue(all(text[s:e] == w for w, s, e in split_words(text)))

    def test_mask_marks_first_subtoken_after_prompt(self):
        # [CLS] <<ENT>> person <<SEP>> Élo ##die Brume [SEP]
        ids = [None, 0, 1, 2, 3, 3, 4, None]
        self.assertEqual(word_mask(ids, 3), [0, 0, 0, 0, 1, 0, 2, 0])

    def test_flat_overlap_rules(self):
        self.assertTrue(overlaps((1, 3, "person"), (3, 4, "location")))
        self.assertTrue(overlaps((1, 3, "person"), (1, 3, "location")))
        self.assertFalse(overlaps((1, 2, "person"), (3, 4, "location")))

    def test_too_long_text_is_rejected_not_truncated(self):
        model = NativeGliner.__new__(NativeGliner)
        model.max_len = 3
        with self.assertRaises(ValueError):
            model.predict_entities("un deux trois quatre", ["person"])
        self.assertEqual(model.predict_entities("   ", ["person"]), [])

    def test_windows_use_native_splitter(self):
        class Fake(NativeGliner):
            def __init__(self):
                self.data_processor = self

            def predict_entities(self, text, labels, threshold=0.5):
                start = text.find("Élodie")
                return [] if start < 0 else [{"start": start, "end": start + 6, "text": "Élodie",
                                              "label": "person", "score": 0.9}]

        hits = detect_windows(Fake(), "mot " * 150 + "Élodie")
        self.assertEqual([(h.kind, h.end - h.start) for h in hits], [("PER", 6)])


@unittest.skipUnless(HAS_NUMPY, "numpy is part of the staged runtime only")
class NativeDecodeTests(unittest.TestCase):
    def test_span_index_and_greedy_decoding(self):
        import numpy as np
        from plivoile_engine.gliner_onnx import decode, span_index

        self.assertEqual(span_index(2, 2).tolist(), [[0, 0], [0, 1], [1, 1], [1, 2]])
        probs = np.zeros((3, 2, 2), dtype=np.float32)
        probs[0, 1, 0] = 0.9  # words 0-1 person
        probs[1, 0, 1] = 0.8  # word 1 location, overlaps the better span
        probs[2, 0, 1] = 0.7  # word 2 location
        probs[2, 1, 0] = 0.99  # words 2-3: beyond the text, ignored
        self.assertEqual(decode(probs, 3, ["person", "location"], 0.5),
                         [(0, 1, "person", float(np.float32(0.9))),
                          (2, 2, "location", float(np.float32(0.7)))])


if __name__ == "__main__":
    unittest.main()
