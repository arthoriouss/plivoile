"""Review-only candidate routing. No candidate is silently discarded."""

from dataclasses import dataclass
from typing import Sequence

from .contracts import Detection, Detector, analysis_response

POLICY_VERSION = "hybrid-review-v1"
STRUCTURED = frozenset({"EMAIL", "TEL", "IBAN", "TVA", "SIREN", "SIRET"})
BUSINESS = frozenset({"ADR", "DOB", "EMP", "NIR", "REF"})
LANGUAGE = frozenset({"PER", "ORG", "LOC"})


@dataclass(frozen=True)
class ReviewCandidate:
    start: int
    end: int
    kind: str
    sources: tuple[str, ...]
    priority: str


@dataclass(frozen=True)
class ReviewGroup:
    start: int
    end: int
    candidates: tuple[ReviewCandidate, ...]


def preferred(hit: Detection) -> bool:
    # Category-specific routing is a hypothesis, not a calibrated score.
    return (
        (hit.kind in STRUCTURED and hit.detector == "fr-rules")
        or (hit.kind in BUSINESS and hit.detector == "presidio-business-fr")
        or (hit.kind in LANGUAGE and hit.detector == "gliner-multi-v21")
    )


def review_groups(text: str, hits: Sequence[Detection]) -> tuple[ReviewGroup, ...]:
    """Group overlapping spans while retaining category and detector evidence."""
    analysis_response(text, hits)
    evidence: dict[tuple[int, int, str], list[Detection]] = {}
    for hit in hits:
        evidence.setdefault((hit.start, hit.end, hit.kind), []).append(hit)
    candidates = []
    for (start, end, kind), members in evidence.items():
        sources = tuple(sorted({hit.detector for hit in members}))
        priority = "preferred" if any(preferred(hit) for hit in members) else "review"
        candidates.append(ReviewCandidate(start, end, kind, sources, priority))
    candidates.sort(key=lambda hit: (hit.start, -hit.end, hit.kind))
    groups: list[ReviewGroup] = []
    current: list[ReviewCandidate] = []
    end = 0
    for hit in candidates:
        if current and hit.start >= end:
            groups.append(ReviewGroup(current[0].start, end, tuple(current)))
            current = []
        end = max(end, hit.end) if current else hit.end
        current.append(hit)
    if current:
        groups.append(ReviewGroup(current[0].start, end, tuple(current)))
    return tuple(groups)


class HybridReviewDetector:
    """Expose the complete candidate set or a diagnostic preferred subset.

    The preferred subset is for benchmark comparison only. Neither mode
    authorizes replacement or export.
    """

    def __init__(self, detectors: Sequence[Detector], *, preferred_only: bool = False):
        if not detectors:
            raise ValueError("At least one detector required.")
        self.detectors = tuple(detectors)
        self.preferred_only = preferred_only

    def detect(self, text: str) -> list[Detection]:
        hits = [hit for detector in self.detectors for hit in detector.detect(text)]
        groups = review_groups(text, hits)
        return [
            Detection(hit.start, hit.end, hit.kind, "hybrid-review")
            for group in groups for hit in group.candidates
            if not self.preferred_only or hit.priority == "preferred"
        ]
