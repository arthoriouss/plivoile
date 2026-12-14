"""Compare local detectors on synthetic PPB cases, with aggregate-only output."""

import argparse
from itertools import combinations
import json
from importlib import metadata
from pathlib import Path
import platform
from time import perf_counter

from .benchmark import benchmark, select_cases
from . import benchmark_extended, benchmark_extension_b, benchmark_extension_c
from .detection import FrenchRules
from .gliner_detector import (
    GLiNERDetector, MODEL_ID, MODEL_REVISION, WEIGHTS_SHA256,
    BACKBONE_REVISION, LABELS, THRESHOLD, WINDOW_WORDS, OVERLAP_WORDS,
)
from .nlp import PresidioFrenchDetector
from . import camembert_detector as camembert


class CachedDetector:
    def __init__(self, tables):
        self.tables = tables

    def detect(self, text):
        return [hit for table in self.tables for hit in table[text]]


def select_nlp_cases(version, split, suite):
    if version not in {"extension-a", "extension-b", "extension-c"}:
        return select_cases(version, split, suite)
    if suite != "core" or split not in {"dev", "holdout"}:
        raise ValueError("Extensions support only core dev and holdout.")
    module = {
        "extension-a": benchmark_extended,
        "extension-b": benchmark_extension_b,
        "extension-c": benchmark_extension_c,
    }[version]
    return module.CORPUS_VERSION, tuple(
        case for case in module.corpus() if case.split == split
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-directory", type=Path, required=True)
    parser.add_argument("--camembert-directory", type=Path)
    parser.add_argument("--business-recognizers", action="store_true")
    parser.add_argument("--hybrid-review", action="store_true")
    parser.add_argument("--corpus", choices=("v1", "v2", "extension-a", "extension-b", "extension-c"), default="v2")
    parser.add_argument("--suite", choices=("core", "unicode", "uppercase", "spacing", "long-context"), default="core")
    parser.add_argument("--split", choices=("dev", "holdout"), default="holdout")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    version, cases = select_nlp_cases(args.corpus, args.split, args.suite)
    import psutil
    process = psutil.Process()
    rss = lambda: process.memory_info().rss
    baseline = rss()
    detectors = {}
    loading = {}
    factories = [
        ("rules", FrenchRules),
        ("presidio-spacy", PresidioFrenchDetector),
        ("gliner", lambda: GLiNERDetector(args.model_directory)),
    ]
    if args.camembert_directory:
        factories.append(("camembert", lambda: camembert.CamembertDetector(args.camembert_directory)))
    if args.business_recognizers:
        factories.append(("presidio-business", lambda: detectors["presidio-spacy"].business_detector()))
    for name, factory in factories:
        before = rss()
        started = perf_counter()
        detectors[name] = factory()
        loading[name] = {"seconds": perf_counter() - started,
                         "rss_before_bytes": before, "rss_after_bytes": rss()}
    tables = {}
    inference = {}
    for name, detector in detectors.items():
        started = perf_counter()
        table = {}
        sampled_peak = rss()
        for case in cases:
            table[case.text] = tuple(detector.detect(case.text))
            sampled_peak = max(sampled_peak, rss())
        inference[name] = {"seconds": perf_counter() - started,
                           "sampled_process_rss_bytes": sampled_peak}
        tables[name] = table
    results = {}
    for size in range(1, len(detectors) + 1):
        for names in combinations(detectors, size):
            report = benchmark(CachedDetector([tables[n] for n in names]), cases,
                               corpus_version=version)
            # Cached union timing is not inference performance.
            report.pop("timing")
            results["+".join(names)] = report
    if args.hybrid_review:
        from .hybrid_policy import HybridReviewDetector, POLICY_VERSION

        cached = [CachedDetector([table]) for table in tables.values()]
        for mode, preferred_only in (("review-all", False), ("review-preferred-diagnostic", True)):
            result = benchmark(HybridReviewDetector(cached, preferred_only=preferred_only),
                               cases, corpus_version=version)
            result.pop("timing")
            results[mode] = result
    report = {
        "corpus_version": version, "split": args.split, "suite": args.suite,
        "model": MODEL_ID, "model_revision": MODEL_REVISION,
        "weights_sha256": WEIGHTS_SHA256, "backbone_revision": BACKBONE_REVISION,
        "labels": LABELS, "threshold": THRESHOLD,
        "window_words": WINDOW_WORDS, "overlap_words": OVERLAP_WORDS,
        "environment": {"python": platform.python_version(), "system": platform.system(),
                        "machine": platform.machine(), "device": "cpu",
                        "versions": {p: metadata.version(p) for p in
                                     ("gliner", "torch", "transformers", "presidio-analyzer", "spacy", "fr-core-news-md")}},
        "baseline_process_rss_bytes": baseline,
        "loading": loading, "individual_inference": inference, "results": results,
        "measurement_note": "Sequential shared-process RSS snapshots, not isolated peak RAM. Inference includes Python bookkeeping; unions reuse cached candidates and have no inferred runtime.",
    }
    if args.camembert_directory:
        report["camembert"] = {
            "model": camembert.MODEL_ID, "revision": camembert.MODEL_REVISION,
            "weights_sha256": camembert.WEIGHTS_SHA256,
            "labels": camembert.LABELS, "excluded_labels": sorted(camembert.EXCLUDED),
            "window_tokens": camembert.WINDOW_TOKENS, "stride": camembert.STRIDE,
        }
    if args.business_recognizers:
        from .business_recognizers import POLICY_VERSION, KINDS

        report["business_recognizers"] = {"policy_version": POLICY_VERSION, "categories": KINDS}
    if args.hybrid_review:
        report["hybrid_review_policy"] = POLICY_VERSION
    encoded = json.dumps(report, indent=2, sort_keys=True, allow_nan=False)
    args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)


if __name__ == "__main__":
    main()
