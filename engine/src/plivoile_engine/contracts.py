"""Pure detection contracts and explicit Unicode offset conversion."""

from dataclasses import dataclass
import math
import re
from typing import Protocol, Sequence

from . import PROTOCOL_VERSION


@dataclass(frozen=True, slots=True)
class Detection:
    """Half-open Python code-point offsets into the exact input text."""

    start: int
    end: int
    kind: str
    detector: str
    confidence: float | None = None


class Detector(Protocol):
    def detect(self, text: str) -> Sequence[Detection]:
        """Return candidates, not an authorization to disclose a document."""
        ...


def _utf16_boundaries(text: str) -> list[int]:
    boundaries = [0]
    for char in text:
        code = ord(char)
        if 0xD800 <= code <= 0xDFFF:
            raise ValueError("Invalid Unicode input.")
        boundaries.append(boundaries[-1] + (2 if code > 0xFFFF else 1))
    return boundaries


def _validate(detection: Detection, length: int) -> None:
    if (
        type(detection.start) is not int
        or type(detection.end) is not int
        or not 0 <= detection.start < detection.end <= length
    ):
        raise ValueError("Invalid detection offsets.")
    if not isinstance(detection.kind, str) or not re.fullmatch(
        r"[A-Z][A-Z0-9_]{0,31}", detection.kind
    ):
        raise ValueError("Invalid detection kind.")
    if not isinstance(detection.detector, str) or not re.fullmatch(
        r"[a-z][a-z0-9_-]{0,63}", detection.detector
    ):
        raise ValueError("Invalid detector identifier.")
    score = detection.confidence
    if score is not None and (
        type(score) not in (int, float)
        or not 0 <= score <= 1
        or not math.isfinite(score)
    ):
        raise ValueError("Invalid detection confidence.")


def analysis_response(text: str, detections: Sequence[Detection]) -> dict:
    """Encode validated candidates for future local TypeScript IPC.

    Overlaps remain candidates for later resolution; this does not authorize
    replacement. Never normalize the source text before computing offsets.
    No source values are included in this response.
    """
    boundaries = _utf16_boundaries(text)
    result = []
    for detection in detections:
        _validate(detection, len(text))
        result.append(
            {
                "start": boundaries[detection.start],
                "end": boundaries[detection.end],
                "kind": detection.kind,
                "detector": detection.detector,
                "confidence": detection.confidence,
            }
        )
    return {
        "protocol_version": PROTOCOL_VERSION,
        "offset_encoding": "utf16",
        "detections": result,
    }
