"""Compare three local detector configurations on the same synthetic PPB cases."""

import argparse
import json
import os
from pathlib import Path
import platform
from time import perf_counter

from .benchmark import benchmark
from .benchmark_corpus import CORPUS_VERSION, corpus
from .detection import CombinedDetector, FrenchRules
from .nlp import PresidioFrenchDetector


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("dev", "holdout", "all"), default="holdout")
    parser.add_argument("--output", type=Path, help="Optional aggregate JSON report path.")
    args = parser.parse_args()
    cases = tuple(c for c in corpus() if args.split == "all" or c.split == args.split)

    rules = FrenchRules()
    started = perf_counter()
    nlp = PresidioFrenchDetector()
    load_seconds = perf_counter() - started
    configurations = {
        "fr-rules": rules,
        "presidio-spacy-md": nlp,
        "rules-plus-presidio-spacy-md": CombinedDetector([rules, nlp]),
    }
    report = {
        "corpus_version": CORPUS_VERSION,
        "split": args.split,
        "environment": {
            "python": platform.python_version(),
            "system": platform.system(),
            "machine": platform.machine(),
            "logical_cpus": os.cpu_count(),
            "dependencies": nlp.versions,
            "device": "cpu",
        },
        "nlp_initialization_seconds": load_seconds,
        "timing_note": "Sequential runs with a shared loaded NLP model; timings are diagnostic.",
        "results": {name: benchmark(detector, cases) for name, detector in configurations.items()},
    }
    encoded = json.dumps(report, indent=2, sort_keys=True, allow_nan=False)
    if args.output:
        args.output.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)


if __name__ == "__main__":
    main()
