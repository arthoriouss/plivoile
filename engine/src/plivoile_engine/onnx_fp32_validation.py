"""Independent process profiles and exact candidate parity for FP32 GLiNER."""
import argparse
import json
from pathlib import Path
import platform
import shutil
from time import perf_counter

from .benchmark import benchmark, select_cases
from .benchmark_extended import corpus, CORPUS_VERSION
from .gliner_detector import GLiNERDetector, MODEL_REVISION
from .onnx_gliner import OnnxDetector, candidate_keys


def export_fp32(source_dir, target):
    if target.exists():
        raise ValueError("Export directory must be new.")
    source = GLiNERDetector(source_dir)
    target.mkdir(parents=True)
    source.model.export_to_onnx(save_dir=str(target), onnx_filename="model.onnx",
                                quantize=False, opset=19)
    shutil.copyfile(source_dir / "gliner_config.json", target / "gliner_config.json")
    if not (target / "model.onnx").is_file():
        raise RuntimeError("Missing exported graph.")


def cases_for(suite):
    if suite == "extension-a":
        return CORPUS_VERSION, tuple(c for c in corpus() if c.split == "holdout")
    return select_cases("v2", "holdout", suite)


def measure(backend, source_dir, target, suite):
    import psutil
    process = psutil.Process()
    rss = lambda: process.memory_info().rss
    before = rss()
    started = perf_counter()
    detector = (GLiNERDetector(source_dir) if backend == "torch"
                else OnnxDetector(target, "model.onnx"))
    initialized = perf_counter() - started
    after = peak = rss()
    version, cases = cases_for(suite)
    candidates = {}
    case_ids = {c.text: c.id for c in cases}
    if len(case_ids) != len(cases):
        raise ValueError("Duplicate benchmark input.")

    class Measured:
        def detect(self, text):
            nonlocal peak
            hits = detector.detect(text)
            peak = max(peak, rss())
            candidates[case_ids[text]] = sorted(candidate_keys(hits))
            return hits

    result = benchmark(Measured(), cases, corpus_version=version)
    return {"backend": backend, "model_revision": MODEL_REVISION, "suite": suite,
            "system": platform.system(), "rss_before": before, "rss_after_load": after,
            "rss_sampled_high_water": peak, "initialization_seconds": initialized,
            "benchmark": result, "synthetic_candidate_keys": candidates}


def compare(reference, candidate):
    for key in ("suite", "system", "model_revision"):
        if reference[key] != candidate[key]:
            raise ValueError("Mismatched reports.")
    old, new = reference["synthetic_candidate_keys"], candidate["synthetic_candidate_keys"]
    if set(old) != set(new):
        raise ValueError("Mismatched cases.")
    losses = additions = unchanged = 0
    for case_id in old:
        a, b = {tuple(x) for x in old[case_id]}, {tuple(x) for x in new[case_id]}
        losses += len(a - b)
        additions += len(b - a)
        unchanged += len(a & b)
    return {"suite": reference["suite"], "system": reference["system"],
            "lost": losses, "added": additions, "unchanged": unchanged,
            "exact_parity": bool(unchanged) and losses == additions == 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--mode", required=True, choices=("export", "torch", "fp32", "compare"))
    parser.add_argument("--suite", choices=("core", "long-context", "extension-a"), default="core")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("--candidate", type=Path)
    args = parser.parse_args()
    if args.mode == "export":
        export_fp32(args.source, args.target)
        return
    if args.mode == "compare":
        result = compare(json.loads(args.reference.read_text(encoding="utf-8")),
                         json.loads(args.candidate.read_text(encoding="utf-8")))
    else:
        result = measure(args.mode, args.source, args.target, args.suite)
    encoded = json.dumps(result, indent=2, allow_nan=False)
    args.output.write_text(encoded + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "synthetic_candidate_keys"},
                     indent=2, allow_nan=False))
    if args.mode == "compare" and not result["exact_parity"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
