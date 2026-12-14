"""Source-bound, explicit Word candidate review. No disclosure approval."""
from dataclasses import dataclass, field
import secrets

from .contracts import Detection, analysis_response
from .docx_extract import extract_docx
from .docx_reversible import TextEdit, digest, pseudonymize_runs
from .office_residual import residual_office


@dataclass(frozen=True)
class Candidate:
    part: str
    paragraph: int
    hit: Detection
    value: str = field(repr=False)


@dataclass(frozen=True)
class Review:
    source_sha256: str
    candidates: tuple[Candidate, ...] = field(repr=False)
    uninspected_parts: tuple[str, ...] = field(repr=False)


def review_word(data, detector):
    inventory = extract_docx(data)
    if sum(len(p.text) for p in inventory.paragraphs) > 100_000:
        raise ValueError("Word text budget exceeded.")
    candidates = []
    for p in inventory.paragraphs:
        if not p.text.strip():
            continue
        hits = tuple(detector.detect(p.text))
        analysis_response(p.text, hits)
        candidates.extend(Candidate(p.part, p.index, h, p.text[h.start:h.end])
                          for h in hits)
        if len(candidates) > 10_000:
            raise ValueError("Word candidate budget exceeded.")
    return Review(digest(data), tuple(candidates), inventory.uninspected_parts)


def reviewed_plan(data, review, approved_indices):
    if digest(data) != review.source_sha256:
        raise ValueError("Stale Word review.")
    approved = tuple(approved_indices)
    if (not approved or len(approved) > 500
            or any(type(i) is not int or not 0 <= i < len(review.candidates)
                   for i in approved) or len(set(approved)) != len(approved)):
        raise ValueError("Invalid Word selection.")
    paragraphs = {(p.part, p.index): p.text for p in extract_docx(data).paragraphs}
    edits = []
    tokens = {}
    locations = set()
    for i in approved:
        candidate = review.candidates[i]
        h = candidate.hit
        text = paragraphs.get((candidate.part, candidate.paragraph))
        if text is None:
            raise ValueError("Missing selected paragraph.")
        analysis_response(text, (h,))
        if text[h.start:h.end] != candidate.value:
            raise ValueError("Stale candidate value.")
        location = (candidate.part, candidate.paragraph, h.start, h.end)
        if location in locations:
            continue
        locations.add(location)
        if candidate.value not in tokens:
            tokens[candidate.value] = "PVL_" + secrets.token_hex(8).upper()
        edits.append(TextEdit(candidate.part, candidate.paragraph, h.start, h.end,
                              candidate.value, tokens[candidate.value]))
    # Reject overlap explicitly, rather than choosing a detector silently.
    previous = {}
    for edit in sorted(edits, key=lambda e: (e.part, e.paragraph, e.start, e.end)):
        key = (edit.part, edit.paragraph)
        if previous.get(key, 0) > edit.start:
            raise ValueError("Overlapping Word selection.")
        previous[key] = edit.end
    return tuple(edits)


def reviewed_copy(data, review, approved_indices):
    edits = reviewed_plan(data, review, approved_indices)
    copy, snapshot = pseudonymize_runs(data, edits)
    report = residual_office(copy, tuple(sorted({c.value for c in review.candidates})))
    return copy, snapshot, report
