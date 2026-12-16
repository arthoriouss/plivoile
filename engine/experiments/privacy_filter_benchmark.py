"""Compare OpenAI Privacy Filter with the desktop GLiNER graph; synthetic data only.

Two steps, each run explicitly from a local checkout:

  record   Load one model in a fresh offline process, run it on every case of
           the exported synthetic corpus (src/bench/corpus.json) and write the
           candidate offsets, load time, per-document latency and peak RAM.
  score    Compare the recordings with the gold annotations.

Nothing here is used by the application. Recordings hold offsets, labels and
scores only, never source text. Models live outside the repository and are
never committed.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import statistics
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]
CORPUS = ROOT / "src" / "bench" / "corpus.json"

PF_ID = "openai/privacy-filter"
PF_REVISION = "7ffa9a043d54d1be65afb281eddf0ffbe629385b"
PF_WEIGHTS_SHA256 = "06f66b87650b988b04e218285f9fe3df6a4943416b6ffa8171f07bc56cf12a9d"
PF_TOKENIZER_SHA256 = "0614fe83cadab421296e664e1f48f4261fa8fef6e03e63bb75c20f38e37d07d3"
# FP16 GLiNER graph staged by the engine installer (engine-manifest.json, 0.2.1).
GLINER_GRAPH_SHA256 = "090bb416d8f99cf60ec89ea2bfd8905d0471739692e7fec47b086482cee8582b"
PF_ASSETS = ("config.json", "model.safetensors", "tokenizer.json",
             "tokenizer_config.json", "viterbi_calibration.json")

# Privacy Filter labels mapped to the closest Plivoile kind. account_number is
# a generic identifier label; it is scored against the identifier group below.
PF_KINDS = {
    "private_person": "PER", "private_address": "ADR", "private_email": "EMAIL",
    "private_phone": "TEL", "private_date": "DOB", "account_number": "IBAN",
    "private_url": "URL", "secret": "SECRET",
}
# Both taxonomies are compared at this granularity: a candidate counts as
# correct when it overlaps a gold occurrence of the same group.
GROUPS = {
    "PER": "PER", "ORG": "ORG", "ADR": "ADR", "LOC": "ADR", "EMAIL": "EMAIL",
    "TEL": "TEL", "DOB": "DOB", "IBAN": "ID", "SIREN": "ID", "SIRET": "ID",
    "TVA": "ID", "NIR": "ID", "REF": "ID", "EMP": "ID", "URL": "OTHER",
    "SECRET": "OTHER",
}


def load_cases():
    return json.loads(CORPUS.read_text(encoding="utf-8"))


def case_key(case):
    return f"{case['corpus']}|{case['suite']}|{case['id']}"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require_offline():
    if os.environ.get("HF_HUB_OFFLINE") != "1" or os.environ.get("TRANSFORMERS_OFFLINE") != "1":
        raise RuntimeError("Start a fresh process with HF_HUB_OFFLINE=1 and TRANSFORMERS_OFFLINE=1.")


def refuse_pickle(directory):
    if any(p.suffix in {".bin", ".pt", ".pth", ".pkl", ".ckpt"} for p in directory.rglob("*")):
        raise RuntimeError("Pickle-format weights are not permitted.")


def viterbi(log_probs, labels):
    """Constrained BIOES decoding with the published default (zero) biases."""
    import numpy as np

    n = len(labels)
    kind = [label.split("-", 1) if label != "O" else ("O", None) for label in labels]
    allowed = np.full((n, n), -np.inf)
    for i, (tag, cat) in enumerate(kind):
        for j, (next_tag, next_cat) in enumerate(kind):
            if tag in ("O", "E", "S"):
                ok = next_tag in ("O", "B", "S")
            else:
                ok = next_tag in ("I", "E") and next_cat == cat
            if ok:
                allowed[i, j] = 0.0
    start = np.array([0.0 if t in ("O", "B", "S") else -np.inf for t, _ in kind])
    end = np.array([0.0 if t in ("O", "E", "S") else -np.inf for t, _ in kind])
    score = start + log_probs[0]
    back = []
    for row in log_probs[1:]:
        total = score[:, None] + allowed
        back.append(total.argmax(axis=0))
        score = total.max(axis=0) + row
    best = int((score + end).argmax())
    path = [best]
    for pointers in reversed(back):
        best = int(pointers[best])
        path.append(best)
    return path[::-1]


class PrivacyFilter:
    name = "privacy-filter"

    def __init__(self, directory, dtype):
        require_offline()
        directory = directory.resolve(strict=True)
        if any(not (directory / name).is_file() for name in PF_ASSETS):
            raise RuntimeError("Incomplete local Privacy Filter checkpoint.")
        refuse_pickle(directory)
        if sha256(directory / "model.safetensors") != PF_WEIGHTS_SHA256:
            raise RuntimeError("Unexpected Privacy Filter weights digest.")
        if sha256(directory / "tokenizer.json") != PF_TOKENIZER_SHA256:
            raise RuntimeError("Unexpected Privacy Filter tokenizer digest.")
        import torch
        from transformers import AutoModelForTokenClassification, AutoTokenizer

        self.torch = torch
        self.tokenizer = AutoTokenizer.from_pretrained(
            str(directory), local_files_only=True, trust_remote_code=False)
        if not self.tokenizer.is_fast:
            raise RuntimeError("Fast tokenizer required for offsets.")
        self.model = AutoModelForTokenClassification.from_pretrained(
            str(directory), local_files_only=True, trust_remote_code=False,
            use_safetensors=True, dtype=getattr(torch, dtype))
        self.model.to("cpu")
        self.model.eval()
        self.labels = [self.model.config.id2label[i] for i in range(self.model.config.num_labels)]

    def detect(self, text):
        encoded = self.tokenizer(text, return_offsets_mapping=True, return_tensors="pt",
                                 truncation=False)
        offsets = encoded.pop("offset_mapping")[0].tolist()
        if len(offsets) > self.tokenizer.model_max_length:
            raise RuntimeError("Input exceeds the model context.")
        with self.torch.inference_mode():
            logits = self.model(**encoded).logits[0].float()
        log_probs = self.torch.log_softmax(logits, dim=-1).numpy()
        path = viterbi(log_probs, self.labels)
        hits, current = [], None
        for index, label_id in enumerate(path):
            label = self.labels[label_id]
            if label == "O":
                continue
            tag, category = label.split("-", 1)
            prob = float(log_probs[index, label_id])
            if tag in ("B", "S"):
                current = [offsets[index][0], offsets[index][1], category, prob]
            elif current is not None:
                current[1] = offsets[index][1]
                current[3] = min(current[3], prob)
            if tag in ("E", "S") and current is not None:
                hits.append(current)
                current = None
        result = []
        for start, end, category, prob in hits:
            while start < end and text[start].isspace():
                start += 1
            while end > start and text[end - 1].isspace():
                end -= 1
            if start < end:
                result.append([start, end, PF_KINDS[category], round(float(2.718281828 ** prob), 4)])
        return result


class Gliner:
    name = "gliner-onnx"

    def __init__(self, directory, threads):
        require_offline()
        directory = directory.resolve(strict=True)
        refuse_pickle(directory)
        if sha256(directory / "model.onnx") != GLINER_GRAPH_SHA256:
            raise RuntimeError("Unexpected GLiNER graph digest.")
        sys.path.insert(0, str(ROOT / "engine" / "src"))
        from plivoile_engine.gliner_detector import detect_windows
        from gliner import GLiNER
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        # The desktop configuration names its backbone relative to the model folder.
        previous = os.getcwd()
        os.chdir(directory)
        try:
            self.model = GLiNER.from_pretrained(
                str(directory), local_files_only=True, load_onnx_model=True,
                onnx_model_file="model.onnx", map_location="cpu", session_options=options)
        finally:
            os.chdir(previous)
        self._detect = detect_windows

    def detect(self, text):
        return [[h.start, h.end, h.kind, round(h.confidence, 4)]
                for h in self._detect(self.model, text)]


class Business:
    """The Presidio business recognizers of the desktop hybrid engine (no model)."""

    name = "presidio-business"

    def __init__(self):
        sys.path.insert(0, str(ROOT / "engine" / "src"))
        from plivoile_engine.nlp import PresidioFrenchDetector

        self.detector = PresidioFrenchDetector().business_detector()

    def detect(self, text):
        return [[h.start, h.end, h.kind, h.confidence] for h in self.detector.detect(text)]


def record(args):
    import psutil

    process = psutil.Process()
    cases = load_cases()
    rss_start = process.memory_info().rss
    started = perf_counter()
    if args.model == "privacy-filter":
        import torch

        torch.set_num_threads(args.threads)
        detector = PrivacyFilter(args.model_directory, args.dtype)
    elif args.model == "gliner":
        detector = Gliner(args.model_directory, args.threads)
    else:
        detector = Business()
    load_seconds = perf_counter() - started
    rss_loaded = process.memory_info().rss
    detector.detect("Bonjour, ceci est un échauffement sans donnée.")
    latencies, recordings = [], {}
    for case in cases:
        started = perf_counter()
        hits = detector.detect(case["text"])
        latencies.append((perf_counter() - started) * 1000)
        recordings[case_key(case)] = hits
    memory = process.memory_info()
    ordered = sorted(latencies)
    long = [ms for ms, case in zip(latencies, cases) if len(case["text"]) >= 1000]
    report = {
        "model": detector.name,
        "threads": args.threads,
        "dtype": {"privacy-filter": args.dtype, "gliner": "onnx-desktop"}.get(args.model, "rules"),
        "environment": {"python": platform.python_version(), "system": platform.system(),
                        "machine": platform.machine(), "processor": platform.processor(),
                        "logical_cpus": os.cpu_count()},
        "load_seconds": load_seconds,
        "rss_start_bytes": rss_start,
        "rss_after_load_bytes": rss_loaded,
        "rss_end_bytes": memory.rss,
        # Windows reports the true process peak working set.
        "peak_working_set_bytes": getattr(memory, "peak_wset", None),
        "latency_ms": {
            "documents": len(latencies), "total": sum(latencies),
            "mean": statistics.fmean(latencies), "median": statistics.median(latencies),
            "p95": ordered[int(0.95 * (len(ordered) - 1))], "max": ordered[-1],
            "mean_over_1000_chars": statistics.fmean(long) if long else None,
            "documents_over_1000_chars": len(long),
        },
        "candidates": recordings,
    }
    args.output.write_text(json.dumps(report, indent=1, allow_nan=False) + "\n", encoding="utf-8")
    summary = {k: v for k, v in report.items() if k != "candidates"}
    print(json.dumps(summary, indent=2))


def covered(start, end, spans):
    cursor = start
    for left, right in sorted(spans):
        if right <= cursor:
            continue
        if left > cursor:
            return False
        cursor = max(cursor, right)
        if cursor >= end:
            return True
    return False


def prf(tp_pred, fp, tp_gold, fn):
    precision = tp_pred / (tp_pred + fp) if tp_pred + fp else None
    recall = tp_gold / (tp_gold + fn) if tp_gold + fn else None
    f1 = (2 * precision * recall / (precision + recall)
          if precision and recall else (0.0 if precision is not None and recall is not None else None))
    return {"precision": precision, "recall": recall, "f1": f1,
            "candidates": tp_pred + fp, "false_positives": fp, "gold": tp_gold + fn, "missed": fn}


def score(recording, cases, split):
    from collections import defaultdict

    group_counts = defaultdict(lambda: [0, 0, 0, 0])  # tp_pred, fp, tp_gold, fn
    partial = defaultdict(int)  # gold overlapped by a same-group candidate
    kind_recall = defaultdict(lambda: [0, 0])  # recalled, total
    untyped = [0, 0]
    stray = negatives = negative_hits = exact_tp = exact_fp = exact_fn = 0
    for case in cases:
        if split != "all" and case["split"] != split:
            continue
        hits = recording["candidates"][case_key(case)]
        gold = [tuple(g) for g in case["expected"]]
        predicted = {(s, e, k) for s, e, k, _ in hits}
        exact_tp += len(set(gold) & predicted)
        exact_fp += len(predicted - set(gold))
        exact_fn += len(set(gold) - predicted)
        if not gold:
            negatives += 1
            negative_hits += bool(predicted)
        for s, e, k in predicted:
            group = GROUPS[k]
            if any(s < ge and gs < e and GROUPS[gk] == group for gs, ge, gk in gold):
                group_counts[group][0] += 1
            else:
                group_counts[group][1] += 1
            if not any(s < ge and gs < e for gs, ge, _ in gold):
                stray += 1
        all_spans = {(s, e) for s, e, _ in predicted}
        for gs, ge, gk in gold:
            group = GROUPS[gk]
            typed = {(s, e) for s, e, k in predicted if GROUPS[k] == group}
            hit = covered(gs, ge, typed)
            partial[group] += any(s < ge and gs < e for s, e in typed)
            group_counts[group][2 if hit else 3] += 1
            kind_recall[gk][0] += hit
            kind_recall[gk][1] += 1
            untyped[0] += covered(gs, ge, all_spans)
            untyped[1] += 1
    return {
        "split": split,
        "groups": {g: {**prf(*c), "recall_partial": partial[g] / (c[2] + c[3])
                       if c[2] + c[3] else None} for g, c in sorted(group_counts.items())},
        "kind_recall": {k: {"recalled": r, "gold": t, "recall": r / t}
                        for k, (r, t) in sorted(kind_recall.items())},
        "any_label_coverage": {"covered": untyped[0], "gold": untyped[1],
                               "ratio": untyped[0] / untyped[1]},
        "candidates_overlapping_no_gold": stray,
        "negative_documents": negatives,
        "negative_documents_with_candidates": negative_hits,
        "exact_typed": prf(exact_tp, exact_fp, exact_tp, exact_fn),
    }


def score_main(args):
    cases = load_cases()
    report = {}
    for path in args.recordings:
        recording = json.loads(path.read_text(encoding="utf-8"))
        name = f"{recording['model']}-{recording['dtype']}-t{recording['threads']}"
        report[name] = {split: score(recording, cases, split) for split in ("all", "holdout")}
    print(json.dumps(report, indent=2, allow_nan=False))


SOURCES = {"presidio-business": "presidio-business-fr", "gliner-onnx": "gliner-multi-v21",
           "privacy-filter": "gliner-multi-v21"}
DESKTOP_KINDS = set("PER ORG LOC ADR DOB EMP NIR REF EMAIL TEL IBAN TVA SIREN SIRET".split())


def export_main(args):
    """Write desktop sidecar responses for src/bench/hybrid.test.ts (PLIVOILE_HYBRID).

    Privacy Filter candidates are labelled with the GLiNER source so that the
    desktop applies the same model-only policy to them. URL and secret spans
    have no Plivoile kind and are dropped.
    """
    recordings = [json.loads(p.read_text(encoding="utf-8")) for p in args.recordings]
    responses = {}
    for case in load_cases():
        text = case["text"]
        units = [0]
        for char in text:
            units.append(units[-1] + (2 if ord(char) > 0xFFFF else 1))
        detections = []
        for recording in recordings:
            source = SOURCES[recording["model"]]
            for start, end, kind, confidence in recording["candidates"][case_key(case)]:
                if kind in DESKTOP_KINDS:
                    detections.append({"start": units[start], "end": units[end], "kind": kind,
                                       "detector": source, "confidence": confidence})
        responses[case_key(case)] = {"protocol_version": 1, "offset_encoding": "utf16",
                                     "detections": detections}
    args.output.write_text(json.dumps(responses), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    rec = commands.add_parser("record")
    rec.add_argument("--model", choices=("privacy-filter", "gliner", "business"), required=True)
    rec.add_argument("--model-directory", type=Path)
    rec.add_argument("--threads", type=int, default=2)
    rec.add_argument("--dtype", choices=("bfloat16", "float32"), default="bfloat16")
    rec.add_argument("--output", type=Path, required=True)
    sc = commands.add_parser("score")
    sc.add_argument("recordings", type=Path, nargs="+")
    exp = commands.add_parser("export")
    exp.add_argument("recordings", type=Path, nargs="+")
    exp.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    {"record": record, "score": score_main, "export": export_main}[args.command](args)


if __name__ == "__main__":
    main()
