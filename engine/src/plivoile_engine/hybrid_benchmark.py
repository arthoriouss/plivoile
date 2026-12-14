"""Measure the actual FP32 hybrid factory on frozen synthetic holdouts."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
from time import perf_counter

from .benchmark import benchmark, select_cases
from .benchmark_extended import corpus as extension_a, CORPUS_VERSION as version_a
from .benchmark_extension_b import corpus as extension_b, CORPUS_VERSION as version_b
from .benchmark_extension_c import corpus as extension_c, CORPUS_VERSION as version_c
from .business_recognizers import POLICY_VERSION
from .detection import FrenchRules
from .hybrid_worker import build_hybrid


def suites():
    return (
        ("v1-core", *select_cases("v1", "holdout")),
        ("v2-core", *select_cases("v2", "holdout")),
        ("v2-long", *select_cases("v2", "holdout", "long-context")),
        ("extension-a", version_a, tuple(c for c in extension_a() if c.split == "holdout")),
        ("extension-b", version_b, tuple(c for c in extension_b() if c.split == "holdout")),
        ("extension-c", version_c, tuple(c for c in extension_c() if c.split == "holdout")),
    )


def evaluate(detector, sample_rss):
    peak = sample_rss()
    results = {}
    class Measured:
        def detect(self, text):
            nonlocal peak
            hits = detector.detect(text)
            peak = max(peak, sample_rss())
            return hits
    for name, version, cases in suites():
        results[name] = {
            "rules": benchmark(FrenchRules(), cases, corpus_version=version),
            "hybrid": benchmark(Measured(), cases, corpus_version=version),
        }
    return results, peak


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-directory", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    import psutil
    process = psutil.Process()
    rss = lambda: process.memory_info().rss
    baseline = rss()
    with (args.model_directory / "model.onnx").open("rb") as stream:
        graph = hashlib.file_digest(stream, "sha256").hexdigest()
    started = perf_counter()
    detector = build_hybrid(args.model_directory, graph)
    initialization = perf_counter() - started
    after_load = rss()
    results, peak = evaluate(detector, rss)
    report = {
        "engine": "rules+presidio-business+gliner-onnx-fp32",
        "graph_sha256": graph, "platform": platform.system(),
        "business_policy": POLICY_VERSION,
        "initialization_seconds": initialization, "rss_baseline_bytes": baseline,
        "rss_after_load_bytes": after_load, "rss_sampled_high_water_bytes": peak,
        "results": results,
        "note": "Public synthetic holdouts; direct factory, not IPC or export leakage. RSS is sampled, not true peak. Public holdouts are regression checks, not blind evaluation.",
    }
    encoded = json.dumps(report, indent=2, allow_nan=False, sort_keys=True)
    args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)


if __name__ == "__main__":
    main()
