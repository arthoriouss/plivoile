"""Experimental French rules and detector composition (no network or models)."""

import re
from typing import Sequence

from .contracts import Detection, Detector, analysis_response

_SPACE = r"[ \u00a0\u202f]?"
_PHONE_SEPARATOR = r"[ .\-\u00a0\u202f]?"
_WORD = r"[A-ZÀ-ÖØ-Þ](?:[^\W\d_]|['’\-])*"
_RULES = (
    ("EMAIL", re.compile(r"[\w.%+\-]+@[\w.\-]+\.[a-z]{2,}", re.I), 0),
    ("IBAN", re.compile(rf"\bFR[0-9]{{2}}(?:{_SPACE}[A-Z0-9]){{23}}\b", re.I), 0),
    ("TVA", re.compile(rf"\bFR{_SPACE}[0-9A-Z]{{2}}(?:{_SPACE}[0-9]){{9}}\b", re.I), 0),
    ("SIRET", re.compile(rf"\b[0-9]{{3}}{_SPACE}[0-9]{{3}}{_SPACE}[0-9]{{3}}{_SPACE}[0-9]{{5}}\b"), 0),
    ("SIREN", re.compile(rf"\b[0-9]{{3}}{_SPACE}[0-9]{{3}}{_SPACE}[0-9]{{3}}\b"), 0),
    ("TEL", re.compile(rf"(?<!\d)(?:\+33{_PHONE_SEPARATOR}|0)[1-9](?:{_PHONE_SEPARATOR}[0-9]{{2}}){{4}}(?!\d)"), 0),
    ("ORG", re.compile(rf"\b{_WORD}(?: {_WORD}){{0,2}} (?:SASU|SARL|SA|SAS|EURL|SCI)\b"), 0),
    ("PER", re.compile(rf"\b(?:Mme|M\.|Monsieur|Madame) ({_WORD} {_WORD})\b"), 1),
)


def _sort_key(hit: Detection) -> tuple:
    return (hit.start, -hit.end, hit.kind, hit.detector)


class FrenchRules:
    """Return conservative pattern candidates, not verified legal identifiers.

    Invalid checksums or missing labels are not reasons to silently discard a
    possible sensitive identifier. Ambiguous values require human review.
    Only suppress SIREN matches contained in a detected SIRET; other overlaps
    are preserved. No general name, address or organization NER is provided.
    """

    def detect(self, text: str) -> list[Detection]:
        hits: list[Detection] = []
        for kind, pattern, group in _RULES:
            for match in pattern.finditer(text):
                start, end = match.span(group)
                hits.append(Detection(start, end, kind, "fr-rules"))
        sirets = [hit for hit in hits if hit.kind == "SIRET"]
        return sorted(
            (
                hit for hit in hits
                if not (hit.kind == "SIREN" and any(
                    siret.start <= hit.start and hit.end <= siret.end
                    for siret in sirets
                ))
            ),
            key=_sort_key,
        )


class CombinedDetector:
    """Collect validated candidates without silently hiding detector failures."""

    def __init__(self, detectors: Sequence[Detector]):
        if not detectors:
            raise ValueError("At least one detector is required.")
        self._detectors = tuple(detectors)

    def detect(self, text: str) -> list[Detection]:
        hits = [hit for detector in self._detectors for hit in detector.detect(text)]
        analysis_response(text, hits)
        return sorted(hits, key=_sort_key)
