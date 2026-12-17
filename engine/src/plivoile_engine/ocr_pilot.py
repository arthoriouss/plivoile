"""Local OCR adapters and synthetic character/word error metrics."""
from dataclasses import dataclass
import csv
from io import BytesIO, StringIO
import math
import os
from pathlib import Path
import subprocess


def _threads():
    """Threads chosen by the host from the machine's cores, 2 to 8."""
    value = os.environ.get("PLIVOILE_THREADS", "")
    return int(value) if value.isdigit() and 2 <= int(value) <= 8 else 2

@dataclass(frozen=True)
class Region:
    text: str
    polygon: tuple[tuple[int, int], ...]
    score: float


def validate_regions(regions, width, height):
    for region in regions:
        if not isinstance(region.text, str) or not region.text.strip():
            raise ValueError("Invalid OCR text.")
        if not math.isfinite(region.score) or not 0 <= region.score <= 1:
            raise ValueError("Invalid OCR score.")
        if len(region.polygon) < 4 or any(
            not 0 <= x <= width or not 0 <= y <= height
            for x, y in region.polygon
        ):
            raise ValueError("Invalid OCR coordinates.")
    return tuple(regions)


def paddle_regions(result, width, height):
    texts, polygons, scores = (result[k] for k in ("rec_texts", "rec_polys", "rec_scores"))
    regions = [
        Region(text, tuple((int(x), int(y)) for x, y in poly), float(score))
        for text, poly, score in zip(texts, polygons, scores, strict=True)
        if text.strip()
    ]
    return validate_regions(regions, width, height)


class PaddleLocal:
    """Explicit local model directories. No download is requested by this adapter."""
    def __init__(self, detection: Path, recognition: Path, tier="small"):
        if tier not in {"tiny", "small", "medium"}:
            raise ValueError("Unsupported OCR tier.")
        for path in (detection, recognition):
            if not all((path / name).is_file() for name in
                       ("inference.json", "inference.pdiparams", "inference.yml")):
                raise ValueError("Missing provisioned OCR assets.")
        if os.environ.get("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK") != "1":
            raise RuntimeError("Disable remote model source checks before import.")
        from paddleocr import PaddleOCR

        self.pipeline = PaddleOCR(
            text_detection_model_name=f"PP-OCRv6_{tier}_det",
            text_recognition_model_name=f"PP-OCRv6_{tier}_rec",
            text_detection_model_dir=str(detection.resolve()),
            text_recognition_model_dir=str(recognition.resolve()),
            use_doc_orientation_classify=False, use_doc_unwarping=False,
            use_textline_orientation=False, device="cpu", enable_mkldnn=False, cpu_threads=_threads(),
        )

    def recognize(self, image):
        width, height = image.size
        import numpy as np
        bgr = np.asarray(image.convert("RGB"))[:, :, ::-1].copy()
        results = list(self.pipeline.predict(bgr))
        if len(results) != 1:
            raise RuntimeError("Unexpected OCR page count.")
        return paddle_regions(results[0], width, height)


class TesseractLocal:
    def __init__(self, executable: Path):
        self.executable = executable.resolve(strict=True)

    def recognize(self, image):
        width, height = image.size
        stream = BytesIO()
        image.save(stream, format="PNG")
        result = subprocess.run(
            [str(self.executable), "stdin", "stdout", "-l", "fra", "--psm", "6", "tsv"],
            input=stream.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=30, check=True,
        )
        regions = []
        for row in csv.DictReader(StringIO(result.stdout.decode("utf-8")), delimiter="\t"):
            if row["level"] != "5" or not row["text"].strip():
                continue
            x, y, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
            regions.append(Region(row["text"], ((x,y),(x+w,y),(x+w,y+h),(x,y+h)),
                                  float(row["conf"]) / 100))
        return validate_regions(regions, width, height)


def edit_distance(a, b):
    previous = list(range(len(b) + 1))
    for i, left in enumerate(a, 1):
        current = [i]
        for j, right in enumerate(b, 1):
            current.append(min(current[-1] + 1, previous[j] + 1,
                               previous[j-1] + (left != right)))
        previous = current
    return previous[-1]


def error_rates(expected, actual):
    expected = " ".join(expected.split())
    actual = " ".join(actual.split())
    if not expected:
        raise ValueError("Nonempty OCR reference required.")
    return {"cer": edit_distance(expected, actual) / len(expected),
            "wer": edit_distance(expected.split(), actual.split()) / len(expected.split())}
