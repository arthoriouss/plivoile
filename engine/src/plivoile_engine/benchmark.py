"""Offline occurrence benchmark. Reports aggregate counts, never input text."""

import argparse
from collections import defaultdict
from dataclasses import asdict, dataclass
import json
from time import perf_counter
from typing import Iterable

from .benchmark_corpus import CORPUS_VERSION, Case, corpus
from . import benchmark_corpus_v2 as v2
from .contracts import Detector, analysis_response
from .detection import FrenchRules


@dataclass
class Counts:
    tp: int = 0
    fp: int = 0
    fn: int = 0

    def add(self, gold: set, predicted: set) -> None:
        self.tp += len(gold & predicted)
        self.fp += len(predicted - gold)
        self.fn += len(gold - predicted)

    def report(self) -> dict:
        def ratio(n, d):
            return n / d if d else None

        return {
            **asdict(self),
            "precision": ratio(self.tp, self.tp + self.fp),
            "recall": ratio(self.tp, self.tp + self.fn),
            "f1": ratio(2 * self.tp, 2 * self.tp + self.fp + self.fn),
        }


def _covered(gold: tuple[int, int, str], spans: set[tuple[int, int]]) -> bool:
    """Measure complete candidate coverage, even across adjacent spans."""
    start, end, _ = gold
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


def _validate_cases(cases: tuple[Case, ...]) -> None:
    if not cases or len({case.id for case in cases}) != len(cases):
        raise ValueError("Empty benchmark or duplicate case IDs.")
    for case in cases:
        previous = 0
        for start, end, kind in case.expected:
            if not previous <= start < end <= len(case.text) or not kind:
                raise ValueError("Invalid or overlapping gold annotations.")
            previous = end


def benchmark(
    detector: Detector, cases: Iterable[Case], *, corpus_version: str = CORPUS_VERSION
) -> dict:
    samples = tuple(cases)
    _validate_cases(samples)
    exact, boundaries = Counts(), Counts()
    groups = {name: defaultdict(Counts) for name in ("category", "difficulty", "domain")}
    sensitive_docs = fully_covered_docs = negative_docs = negative_false_alarms = 0
    covered = total_gold = duplicate_candidates = 0
    elapsed = 0.0
    for sample in samples:
        started = perf_counter()
        hits = tuple(detector.detect(sample.text))
        elapsed += perf_counter() - started
        analysis_response(sample.text, hits)
        gold = set(sample.expected)
        predicted = {(hit.start, hit.end, hit.kind) for hit in hits}
        duplicate_candidates += len(hits) - len(predicted)
        exact.add(gold, predicted)
        gold_spans = {(start, end) for start, end, _ in gold}
        pred_spans = {(start, end) for start, end, _ in predicted}
        boundaries.add(gold_spans, pred_spans)
        for group, key in (("difficulty", sample.difficulty), ("domain", sample.domain)):
            groups[group][key].add(gold, predicted)
        for kind in {item[2] for item in gold | predicted}:
            groups["category"][kind].add(
                {item for item in gold if item[2] == kind},
                {item for item in predicted if item[2] == kind},
            )
        count = sum(_covered(entity, pred_spans) for entity in gold)
        covered += count
        total_gold += len(gold)
        if gold:
            sensitive_docs += 1
            fully_covered_docs += int(count == len(gold))
        else:
            negative_docs += 1
            negative_false_alarms += int(bool(predicted))

    categories = groups["category"]
    supported = [c.report()["f1"] for c in categories.values() if c.tp + c.fn]
    return {
        "corpus_version": corpus_version,
        "documents": len(samples),
        "gold_occurrences": total_gold,
        "exact": exact.report(),
        "boundary_only": boundaries.report(),
        "macro_f1_gold_categories": sum(supported) / len(supported) if supported else None,
        "coverage": {
            "fully_covered_occurrences": covered,
            "uncovered_occurrences": total_gold - covered,
            "sensitive_documents": sensitive_docs,
            "fully_covered_sensitive_documents": fully_covered_docs,
            "sensitive_documents_with_uncovered_annotations": sensitive_docs - fully_covered_docs,
            "negative_documents": negative_docs,
            "negative_documents_with_candidates": negative_false_alarms,
        },
        "duplicate_candidates": duplicate_candidates,
        "breakdown": {
            group: {key: counts.report() for key, counts in sorted(items.items())}
            for group, items in groups.items()
        },
        "timing": {
            "detector_seconds": elapsed,
            "mean_detector_ms_per_document": elapsed * 1000 / len(samples),
        },
    }


def select_cases(version: str, split: str, suite: str = "core") -> tuple[str, tuple[Case, ...]]:
    if split not in ("dev", "holdout", "all"):
        raise ValueError("Unknown benchmark split.")
    if version == "v1" and suite == "core":
        name, samples = CORPUS_VERSION, corpus()
    elif version == "v2":
        name, samples = v2.CORPUS_VERSION, v2.corpus(suite)
    else:
        raise ValueError("Unknown corpus or unsupported suite.")
    return name, tuple(c for c in samples if split == "all" or c.split == split)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("dev", "holdout", "all"), default="holdout")
    parser.add_argument("--corpus", choices=("v1", "v2"), default="v1")
    parser.add_argument("--suite", choices=v2.SUITES, default="core")
    args = parser.parse_args()
    version, cases = select_cases(args.corpus, args.split, args.suite)
    report = benchmark(FrenchRules(), cases, corpus_version=version)
    report.update({"detector": "fr-rules", "split": args.split, "suite": args.suite})
    if args.corpus == "v2" and args.suite != "core":
        _, originals = select_cases("v2", args.split)
        changed = sum(a.text != b.text for a, b in zip(originals, cases, strict=True))
        report["robustness_inputs"] = {
            "changed": changed,
            "unchanged_controls": len(cases) - changed,
        }
    print(json.dumps(report, indent=2, sort_keys=True, allow_nan=False))


if __name__ == "__main__":
    main()
