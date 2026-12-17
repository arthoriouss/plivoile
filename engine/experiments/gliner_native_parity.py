"""Check that the shipped ONNX wrapper matches the gliner library on one graph.

Runs both wrappers on every synthetic v2 case, all suites and splits, and on
the raw window level. Offsets, labels and counts must be identical; scores may
differ by float32 rounding only, since numpy and PyTorch round the sigmoid
differently (one unit in the last place, about 1.2e-7). Needs the build
environment, where gliner is installed. Prints counts only, never text.
"""
import argparse
import json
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


def compare(reference, native, tolerance, report):
    """Count the kind of each difference; return True when within tolerance."""
    if len(reference) != len(native):
        report["count_mismatches"] += 1
        return False
    if any(a[:4] != b[:4] for a, b in zip(reference, native)):
        report["span_mismatches"] += 1
        return False
    gap = max((abs(a[4] - b[4]) for a, b in zip(reference, native)), default=0.0)
    report["max_score_gap"] = max(report["max_score_gap"], gap)
    return gap <= tolerance


def same_hits(reference, native, tolerance):
    if isinstance(reference, str) or isinstance(native, str) or len(reference) != len(native):
        return reference == native
    return all((a.start, a.end, a.kind, a.detector) == (b.start, b.end, b.kind, b.detector)
               and abs(a.confidence - b.confidence) <= tolerance
               for a, b in zip(reference, native))


def outcome(call, text):
    try:
        return call(text)
    except Exception as error:  # compared by type only, never by message
        return type(error).__name__


def run(directory, filename, tolerance):
    library = LibraryOnnxDetector(directory, filename)
    native = OnnxDetector(directory, filename)
    texts = list(dict.fromkeys(case.text for suite in v2.SUITES for case in v2.corpus(suite)))
    report = {"texts": len(texts), "reference_entities": 0, "differing_texts": 0,
              "count_mismatches": 0, "span_mismatches": 0, "hit_mismatches": 0,
              "errors": 0, "max_score_gap": 0.0}
    for text in texts:
        reference = outcome(lambda t: raw(library.model, t), text)
        candidate = outcome(lambda t: raw(native.model, t), text)
        if isinstance(reference, str) or isinstance(candidate, str):
            report["errors"] += 1
            report["differing_texts"] += reference != candidate
            continue
        report["reference_entities"] += len(reference)
        same_raw = compare(reference, candidate, tolerance, report)
        hits = same_hits(outcome(library.detect, text), outcome(native.detect, text), tolerance)
        report["hit_mismatches"] += not hits
        report["differing_texts"] += not (same_raw and hits)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--graph", type=Path, required=True)
    parser.add_argument("--filename", default="model.onnx")
    parser.add_argument("--tolerance", type=float, default=1e-6)
    args = parser.parse_args()
    report = run(args.graph.resolve(strict=True), args.filename, args.tolerance)
    print(json.dumps(report))
    if report["differing_texts"] or not report["reference_entities"]:
        sys.exit("Native GLiNER wrapper differs from the gliner library.")


if __name__ == "__main__":
    main()
