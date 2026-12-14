"""Aggregate exact category/value metrics for the synthetic baseline corpus."""

from dataclasses import dataclass
from typing import Iterable

from .contracts import Detector, analysis_response


@dataclass(frozen=True, slots=True)
class Evaluation:
    true_positives: int
    false_positives: int
    false_negatives: int

    @property
    def precision(self) -> float | None:
        total = self.true_positives + self.false_positives
        return self.true_positives / total if total else None

    @property
    def recall(self) -> float | None:
        total = self.true_positives + self.false_negatives
        return self.true_positives / total if total else None


def evaluate(detector: Detector, cases: Iterable[dict]) -> Evaluation:
    """Count unique (category, value) pairs per case, not occurrence coverage.

    The current corpus annotates values rather than spans. Repeated matches
    count once per case. Only aggregate counts are returned; no source text.
    This metric cannot establish that all occurrences were protected.
    """
    tp = fp = fn = 0
    for case in cases:
        text = case["text"]
        hits = detector.detect(text)
        analysis_response(text, hits)
        actual = {(hit.kind, text[hit.start:hit.end]) for hit in hits}
        expected = {(item["kind"], item["value"]) for item in case["expected"]}
        tp += len(actual & expected)
        fp += len(actual - expected)
        fn += len(expected - actual)
    return Evaluation(tp, fp, fn)
