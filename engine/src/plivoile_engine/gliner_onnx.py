"""Run the exported GLiNER span graph with onnxruntime alone, without PyTorch.

Mirrors gliner 0.2.30 inference for this checkpoint: whitespace word splitter,
"<<ENT>> label ... <<SEP>>" prompt, first-subtoken word mask, every span up to
max_width words, sigmoid scores and flat greedy decoding. The same graph and
weights are used; only the Python wrapper changes. experiments/
gliner_native_parity.py compares both wrappers on the synthetic corpus.
"""
import json
from pathlib import Path
import re

WORD = re.compile(r"\w+(?:[-_]\w+)*|\S")
INPUTS = {"input_ids", "attention_mask", "words_mask", "text_lengths", "span_idx", "span_mask"}


def split_words(text):
    for match in WORD.finditer(text):
        yield match.group(), match.start(), match.end()


def word_mask(word_ids, skip):
    """1-based word index on each word's first subtoken, 0 elsewhere."""
    mask, previous = [], None
    for word in word_ids:
        if word is None or word < skip or word == previous:
            mask.append(0)
        else:
            mask.append(word - skip + 1)
        previous = word
    return mask


def span_index(count, width):
    import numpy as np

    starts = np.repeat(np.arange(count, dtype=np.int64), width)
    ends = starts + np.tile(np.arange(width, dtype=np.int64), count)
    return np.stack([starts, ends], axis=1)


def overlaps(a, b):
    return a[:2] == b[:2] or not (a[0] > b[1] or b[0] > a[1])


def decode(probs, count, labels, threshold):
    """Flat NER: best-scoring spans first, no overlap, then left to right."""
    import numpy as np

    starts, widths, classes = np.nonzero(probs > threshold)
    found = [(s, s + w, labels[c], float(probs[s, w, c]))
             for s, w, c in zip(starts.tolist(), widths.tolist(), classes.tolist())
             if s + w < count]
    found.sort(key=lambda span: -span[3])
    kept = []
    for span in found:
        if not any(overlaps(span, other) for other in kept):
            kept.append(span)
    kept.sort(key=lambda span: span[0])
    return kept


class NativeGliner:
    """Duck-types the gliner model surface used by gliner_detector.detect_windows."""

    def __init__(self, directory: Path, filename: str, options):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        config = json.loads((directory / "gliner_config.json").read_text(encoding="utf-8"))
        if (config.get("span_mode") != "markerV0"
                or config.get("subtoken_pooling", "first") != "first"
                or config.get("words_splitter_type", "whitespace") != "whitespace"):
            raise RuntimeError("Unsupported GLiNER configuration.")
        self.max_width = int(config["max_width"])
        self.max_len = int(config["max_len"])
        self.ent_token = config.get("ent_token", "<<ENT>>")
        self.sep_token = config.get("sep_token", "<<SEP>>")
        tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
        tokenizer.no_truncation()
        tokenizer.no_padding()
        for token in (self.ent_token, self.sep_token):
            if tokenizer.token_to_id(token) is None:
                raise RuntimeError("GLiNER prompt token missing from the tokenizer.")
        self.tokenizer = tokenizer
        self.session = ort.InferenceSession(
            str(directory / filename), options, providers=["CPUExecutionProvider"])
        if {i.name for i in self.session.get_inputs()} != INPUTS:
            raise RuntimeError("Unexpected GLiNER graph inputs.")
        self.data_processor = self

    @staticmethod
    def words_splitter(text):
        return split_words(text)

    def predict_entities(self, text, labels, threshold=0.5):
        import numpy as np

        words = list(split_words(text))
        if not words:
            return []
        if len(words) > self.max_len:
            # gliner would warn and keep a prefix: never treat a cut text as clean.
            raise ValueError("Text would be truncated.")
        labels = list(dict.fromkeys(labels))
        prompt = []
        for label in labels:
            prompt += [self.ent_token, label]
        prompt.append(self.sep_token)
        encoding = self.tokenizer.encode(prompt + [w for w, _, _ in words], is_pretokenized=True)
        count = len(words)
        spans = span_index(count, self.max_width)
        feeds = {
            "input_ids": np.array([encoding.ids], dtype=np.int64),
            "attention_mask": np.array([encoding.attention_mask], dtype=np.int64),
            "words_mask": np.array([word_mask(encoding.word_ids, len(prompt))], dtype=np.int64),
            "text_lengths": np.array([[count]], dtype=np.int64),
            "span_idx": spans[None],
            "span_mask": (spans[:, 1] < count)[None],
        }
        logits = self.session.run(["logits"], feeds)[0]
        if logits.shape != (1, count, self.max_width, len(labels)):
            raise RuntimeError("Unexpected GLiNER output shape.")
        probs = 1 / (1 + np.exp(-logits[0]))
        return [{"start": words[s][1], "end": words[e][2], "text": text[words[s][1]:words[e][2]],
                 "label": label, "score": score}
                for s, e, label, score in decode(probs, count, labels, threshold)]
