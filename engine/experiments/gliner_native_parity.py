"""Check that the shipped ONNX wrapper matches the gliner library on one graph.

Runs both wrappers on every synthetic v2 case, all suites and splits, and on
the raw window level (offsets, labels and scores). Needs the build
environment, where gliner is installed. Prints counts only, never text.
"""
import argparse
import json
import math
from pathlib import Path
import sys

from plivoile_engine import benchmark_corpus_v2 as v2
from plivoile_engine.gliner_detector import LABELS, THRESHOLD, windows
from plivoile_engine.onnx_gliner import LibraryOnnxDetector, OnnxDetector


def raw(model, text):
    found = []
    for start, end in windows(text, model.data_processor.words_splitter):
        found += [(start, e["start"], e["end"], e["label"], e["score"])
                  for e in model.predict_entities(text[start:end], list(LABELS), threshold=THRESHOLD)]
    return found


def compare(reference, native, tolerance):
    if len(reference) != len(native):
        return False
    return all(a[:4] == b[:4] and math.isclose(a[4], b[4], rel_tol=0, abs_tol=tolerance)
               for a, b in zip(reference, native))


def run(directory, filename, tolerance):
    library = LibraryOnnxDetector(directory, filename)
    native = OnnxDetector(directory, filename)
    texts = list(dict.fromkeys(case.text for suite in v2.SUITES for case in v2.corpus(suite)))
    differing, entities = 0, 0
    for text in texts:
        reference = raw(library.model, text)
        entities += len(reference)
        same_raw = compare(reference, raw(native.model, text), tolerance)
        same_hits = library.detect(text) == native.detect(text)
        differing += not (same_raw and same_hits)
    return {"texts": len(texts), "reference_entities": entities, "differing_texts": differing}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=Path, required=True)
    parser.add_argument("--filename", default="model.onnx")
    parser.add_argument("--tolerance", type=float, default=0.0)
    args = parser.parse_args()
    report = run(args.graph.resolve(strict=True), args.filename, args.tolerance)
    print(json.dumps(report))
    if report["differing_texts"] or not report["reference_entities"]:
        sys.exit("Native GLiNER wrapper differs from the gliner library.")


if __name__ == "__main__":
    main()
