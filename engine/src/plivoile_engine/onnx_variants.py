"""Smaller GLiNER graphs (FP16, INT8) measured against the FP32 graph.

Each variant directory holds its graph as model.onnx, so the hybrid worker
and the staging path stay unchanged. Synthetic PPB holdouts only, unchanged
labels and thresholds. A variant is acceptable only with exact candidate
parity with FP32; the report never selects one by itself.
"""
import argparse
import json
from pathlib import Path
import shutil

from .onnx_fp32_validation import compare, measure

VARIANTS = ("fp16", "int8")


def companions(fp32_dir, target):
    """Copy everything exported beside the graph, including the tokenizer with
    the GLiNER special tokens: without it every variant detects nothing."""
    for item in fp32_dir.iterdir():
        if item.name != "model.onnx" and item.is_file():
            shutil.copyfile(item, target / item.name)


def convert(fp32_dir, target, variant):
    if variant not in VARIANTS:
        raise ValueError("Unsupported variant.")
    if target.exists():
        raise ValueError("Variant directory must be new.")
    source = fp32_dir / "model.onnx"
    if not source.is_file():
        raise ValueError("Missing FP32 graph.")
    target.mkdir(parents=True)
    graph = target / "model.onnx"
    if variant == "fp16":
        import onnx
        from onnxruntime.transformers.float16 import convert_float_to_float16

        model = onnx.load(str(source))
        # Keep float32 inputs and outputs: the GLiNER runtime feeds float32.
        onnx.save(convert_float_to_float16(model, keep_io_types=True), str(graph))
    else:
        from onnxruntime.quantization import QuantType, quantize_dynamic

        quantize_dynamic(str(source), str(graph), weight_type=QuantType.QInt8)
    companions(fp32_dir, target)
    if not graph.is_file():
        raise RuntimeError("Missing converted graph.")


def summary(reports, parities):
    """Markdown table for the job summary: aggregate synthetic metrics only."""
    lines = ["| Suite | Variant | Graph MB | Exact recall | Exact precision | Lost | Added |"
             " Load s | RSS MB |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    ratio = lambda value: "-" if value is None else f"{value:.3f}"
    for report in reports:
        exact = report["benchmark"]["exact"]
        parity = parities.get((report["suite"], report["backend"]))
        lines.append("| {} | {} | {:.0f} | {} | {} | {} | {} | {:.1f} | {:.0f} |".format(
            report["suite"], report["backend"], report["graph_bytes"] / 2**20,
            ratio(exact["recall"]), ratio(exact["precision"]),
            "-" if parity is None else parity["lost"],
            "-" if parity is None else parity["added"],
            report["initialization_seconds"], report["rss_sampled_high_water"] / 2**20))
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", required=True, choices=("convert", "measure", "summary"))
    parser.add_argument("--variant", choices=("fp32",) + VARIANTS)
    parser.add_argument("--fp32", type=Path)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--suite", choices=("core", "long-context", "extension-a"), default="core")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--reports", type=Path, nargs="*", default=())
    args = parser.parse_args()
    if args.mode == "convert":
        convert(args.fp32, args.target, args.variant)
        return
    if args.mode == "measure":
        result = measure("onnx", None, args.target, args.suite)
        result["backend"] = args.variant
        result["graph_bytes"] = (args.target / "model.onnx").stat().st_size
        args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n",
                               encoding="utf-8")
        return
    reports = [json.loads(p.read_text(encoding="utf-8")) for p in args.reports]
    reference = {r["suite"]: r for r in reports if r["backend"] == "fp32"}
    parities = {(r["suite"], r["backend"]): compare(reference[r["suite"]], r)
                for r in reports if r["backend"] != "fp32"}
    table = summary(reports, parities)
    args.output.write_text(table + "\n", encoding="utf-8")
    print(table)


if __name__ == "__main__":
    main()
