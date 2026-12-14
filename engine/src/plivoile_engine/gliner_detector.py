"""Experimental offline GLiNER adapter. Candidates never authorize export."""

import hashlib
from importlib import metadata
import os
from pathlib import Path
import warnings

from .contracts import Detection, analysis_response

MODEL_ID = "urchade/gliner_multi-v2.1"
MODEL_REVISION = "443d26d654e0324125a96bebd8e796c14ff2efe6"
WEIGHTS_SHA256 = "2100142f31627531497850659dcb3821c99d5e71c08a8e01a98e4b11ef32a199"
BACKBONE_ID = "microsoft/mdeberta-v3-base"
BACKBONE_REVISION = "a0484667b22365f84929a935b5e50a51f71f159d"
GLINER_VERSION = "0.2.30"
LABELS = {
    "person": "PER", "organization": "ORG", "postal address": "ADR",
    "email address": "EMAIL", "phone number": "TEL", "iban": "IBAN",
    "vat identification number": "TVA", "siren number": "SIREN",
    "siret number": "SIRET", "document reference number": "REF",
    "employee identification number": "EMP", "location": "LOC",
    "date of birth": "DOB", "social security number": "NIR",
}
THRESHOLD = 0.5
WINDOW_WORDS = 96
OVERLAP_WORDS = 24


def windows(text, splitter, size=WINDOW_WORDS, overlap=OVERLAP_WORDS):
    """Use the model's actual word splitter; preserve original code-point offsets."""
    if not 0 <= overlap < size:
        raise ValueError("Invalid window configuration.")
    words = list(splitter(text))
    previous = 0
    for _, start, end in words:
        if not previous <= start < end <= len(text):
            raise ValueError("Invalid tokenizer offsets.")
        previous = end
    for index in range(0, len(words), size - overlap):
        stop = min(index + size, len(words))
        start = 0 if index == 0 else words[index][1]
        end = len(text) if stop == len(words) else words[stop - 1][2]
        yield start, end
        if stop == len(words):
            break


def _convert(text, offset, raw):
    kind = LABELS.get(raw.get("label"))
    start, end = raw.get("start"), raw.get("end")
    if kind is None or type(start) is not int or type(end) is not int:
        raise ValueError("Invalid GLiNER result.")
    if not 0 <= start < end <= len(text) or raw.get("text") != text[start:end]:
        raise ValueError("GLiNER result does not match source offsets.")
    score = raw.get("score")
    if type(score) not in (int, float):
        raise ValueError("Missing GLiNER score.")
    result = Detection(start + offset, end + offset, kind, "gliner-multi-v21", score)
    analysis_response(text, [Detection(start, end, kind, result.detector, score)])
    return result


class GLiNERDetector:
    def __init__(self, directory: Path):
        # Set offline flags before importing any ML dependency, in a fresh process.
        if os.environ.get("HF_HUB_OFFLINE") != "1" or os.environ.get("TRANSFORMERS_OFFLINE") != "1":
            raise RuntimeError("Start the experimental process with offline flags.")
        directory = directory.resolve(strict=True)
        weights = directory / "model.safetensors"
        if not weights.is_file() or not (directory / "gliner_config.json").is_file():
            raise RuntimeError("The local GLiNER checkpoint is incomplete.")
        if any(directory.rglob("*.bin")) or any(directory.rglob("*.pt")):
            raise RuntimeError("Pickle-format weights are not permitted.")
        with weights.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != WEIGHTS_SHA256:
            raise RuntimeError("Unexpected GLiNER weights digest.")
        if metadata.version("gliner") != GLINER_VERSION:
            raise RuntimeError("Unexpected GLiNER version.")
        from gliner import GLiNER
        self.model = GLiNER.from_pretrained(str(directory), local_files_only=True)
        self.model.to("cpu")
        self.model.eval()
        if self.model.config.max_len < WINDOW_WORDS:
            raise RuntimeError("Unexpected GLiNER word budget.")

    def detect(self, text: str) -> list[Detection]:
        return detect_windows(self.model, text)


def detect_windows(model, text: str) -> list[Detection]:
    analysis_response(text, [])
    hits = {}
    for start, end in windows(text, model.data_processor.words_splitter):
        chunk = text[start:end]
        # GLiNER can otherwise warn and silently return only a retained prefix.
        # Fail this experiment rather than treating truncated text as clean.
        with warnings.catch_warnings():
            warnings.filterwarnings("error", message=".*truncat.*")
            raw = model.predict_entities(chunk, list(LABELS), threshold=THRESHOLD)
        for entity in raw:
            hit = _convert(chunk, start, entity)
            key = (hit.start, hit.end, hit.kind)
            if key not in hits or hit.confidence > hits[key].confidence:
                hits[key] = hit
    result = sorted(hits.values(), key=lambda h: (h.start, -h.end, h.kind))
    analysis_response(text, result)
    return result
