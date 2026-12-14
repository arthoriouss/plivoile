"""Measure one local detector per fresh process; synthetic inputs only."""

import argparse
import json
from pathlib import Path
import platform
from time import perf_counter

from .benchmark import benchmark, select_cases
from .detection import FrenchRules


def build_detector(name, model_directory):
    if name == "rules":
        return FrenchRules()
    if name == "presidio":
        from .nlp import PresidioFrenchDetector
        return PresidioFrenchDetector()
    if name == "business":
        from .nlp import PresidioFrenchDetector
        return PresidioFrenchDetector().business_detector()
    if name == "gliner":
        from .gliner_detector import GLiNERDetector
        return GLiNERDetector(model_directory)
    if name == "camembert":
        from .camembert_detector import CamembertDetector
        return CamembertDetector(model_directory)
    raise ValueError("Unknown detector.")


def profile(name, model_directory, suite):
    import psutil

    process = psutil.Process()
    rss = lambda: process.memory_info().rss
    baseline = rss()
    started = perf_counter()
    detector = build_detector(name, model_directory)
    initialized = perf_counter() - started
    after_load = rss()
    peak = after_load

    class MeasuredDetector:
        def detect(self, text):
            nonlocal peak
            result = detector.detect(text)
            peak = max(peak, rss())
            return result

    version, cases = select_cases("v2", "holdout", suite)
    report = benchmark(MeasuredDetector(), cases, corpus_version=version)
    return {
        "detector": name,
        "suite": suite,
        "environment": {"system": platform.system(), "machine": platform.machine(),
                        "python": platform.python_version(), "device": "cpu"},
        "initialization_seconds": initialized,
        "rss_baseline_bytes": baseline,
        "rss_after_load_bytes": after_load,
        "rss_sampled_high_water_bytes": peak,
        "rss_final_bytes": rss(),
        "measurement_note": "Fresh process per invocation. RSS sampled after initialization and each document, not a true peak. Detector timing includes sampling overhead.",
        "benchmark": report,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--detector", required=True,
                        choices=("rules", "presidio", "business", "gliner", "camembert"))
    parser.add_argument("--model-directory", type=Path)
    parser.add_argument("--suite", choices=("core", "long-context"), default="core")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.detector in {"gliner", "camembert"} and args.model_directory is None:
        parser.error("A provisioned local model directory is required.")
    report = profile(args.detector, args.model_directory, args.suite)
    encoded = json.dumps(report, indent=2, sort_keys=True, allow_nan=False)
    args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)


if __name__ == "__main__":
    main()
