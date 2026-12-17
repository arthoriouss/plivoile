"""Experimental GLiNER ONNX export and candidate parity; synthetic data only."""
import argparse
import json
import os
from pathlib import Path
import shutil
from time import perf_counter

from .benchmark import benchmark, select_cases
from .gliner_detector import GLiNERDetector, detect_windows, MODEL_REVISION, WEIGHTS_SHA256


def candidate_keys(hits):
    return {(h.start, h.end, h.kind) for h in hits}


def parity(reference, candidate):
    old, new = candidate_keys(reference), candidate_keys(candidate)
    return {"unchanged": len(old & new), "lost": len(old - new), "added": len(new - old)}


def threads():
    """Threads chosen by the host from the machine's cores, 2 to 8."""
    value = os.environ.get("PLIVOILE_THREADS", "")
    return int(value) if value.isdigit() and 2 <= int(value) <= 8 else 2


def _session_options():
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = threads()
    options.inter_op_num_threads = 1
    return options


def _check(directory, filename):
    if filename not in {"model.onnx", "model_quantized.onnx"}:
        raise ValueError("Unsupported ONNX variant.")
    if os.environ.get("HF_HUB_OFFLINE") != "1" or os.environ.get("TRANSFORMERS_OFFLINE") != "1":
        raise RuntimeError("Offline flags required.")
    if not (directory / filename).is_file():
        raise ValueError("Missing local ONNX graph.")


class OnnxDetector:
    """Shipped detector: the ONNX graph with onnxruntime and tokenizers only."""

    def __init__(self, directory, filename):
        _check(directory, filename)
        from .gliner_onnx import NativeGliner

        self.model = NativeGliner(directory, filename, _session_options())

    def detect(self, text):
        return detect_windows(self.model, text)


class LibraryOnnxDetector:
    """Reference wrapper through the gliner library (and PyTorch), build only."""

    def __init__(self, directory, filename):
        _check(directory, filename)
        from gliner import GLiNER

        self.model = GLiNER.from_pretrained(
            str(directory), local_files_only=True, load_onnx_model=True,
            onnx_model_file=filename, map_location="cpu", session_options=_session_options(),
        )

    def detect(self, text):
        return detect_windows(self.model, text)


def export_models(directory, target):
    if target.exists():
        raise ValueError("Export directory must not exist.")
    source = GLiNERDetector(directory)
    target.mkdir(parents=True)
    source.model.export_to_onnx(
        save_dir=str(target), onnx_filename="model.onnx",
        quantized_filename="model_quantized.onnx", quantize=True, opset=19,
    )
    # Preserve the verified source's explicit local backbone configuration.
    shutil.copyfile(directory / "gliner_config.json", target / "gliner_config.json")
    for filename in ("model.onnx", "model_quantized.onnx"):
        if not (target / filename).is_file():
            raise RuntimeError("ONNX export incomplete.")


def evaluate(directory, target):
    version, cases = select_cases("v2", "dev", "core")
    factories = {
        "torch": lambda: GLiNERDetector(directory),
        "onnx-fp32": lambda: OnnxDetector(target, "model.onnx"),
        "onnx-int8": lambda: OnnxDetector(target, "model_quantized.onnx"),
    }
    results = {}
    references = {}
    for name, factory in factories.items():
        started = perf_counter()
        detector = factory()
        load = perf_counter() - started
        counts = {"unchanged": 0, "lost": 0, "added": 0}

        class Measured:
            def detect(self, text):
                hits = detector.detect(text)
                if name == "torch":
                    references[text] = hits
                else:
                    for key, value in parity(references[text], hits).items():
                        counts[key] += value
                return hits

        report = benchmark(Measured(), cases, corpus_version=version)
        results[name] = {"initialization_seconds": load, "benchmark": report,
                         "candidate_parity_vs_torch": counts if name != "torch" else None}
        del detector
    return {"source_revision": MODEL_REVISION, "source_weights_sha256": WEIGHTS_SHA256,
            "split": "dev", "results": results,
            "graph_bytes": {p.name: p.stat().st_size for p in target.iterdir()
                            if p.is_file() and (".onnx" in p.name)},
            "note": "Sequential same-process diagnostic; no isolated RAM or latency guarantee. No holdout tuning."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-directory", type=Path, required=True)
    parser.add_argument("--onnx-directory", type=Path, required=True)
    parser.add_argument("--export-only", action="store_true")
    args = parser.parse_args()
    if args.export_only:
        export_models(args.model_directory, args.onnx_directory)
    else:
        print(json.dumps(evaluate(args.model_directory, args.onnx_directory), indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
