"""Experimental PDF OCR review and masked-copy pipeline, never approval."""
from dataclasses import dataclass, field
import hashlib
from io import BytesIO
import math

from .contracts import analysis_response
from .ocr_pilot import validate_regions
from .pdf_extract import extract_pdf, MAX_TEXT_CHARS
from .pdf_raster_redaction import Mask, raster_copy, SCALE, MAX_PAGES, MAX_PIXELS
from .pdf_spatial import normalized, residual_locations


@dataclass(frozen=True)
class Review:
    source_sha256: str
    proposals: tuple[Mask, ...]
    ocr_pages: int
    empty_ocr_pages: tuple[int, ...]
    native_candidates: int
    ocr_candidates: int


def candidate_masks(regions, width, height, page, detector):
    regions = validate_regions(tuple(regions), math.ceil(width * SCALE),
                               math.ceil(height * SCALE))
    pieces = []
    offsets = []
    cursor = 0
    for region in regions:
        if pieces:
            cursor += 1
        offsets.append((cursor, cursor + len(region.text), region))
        pieces.append(region.text)
        cursor += len(region.text)
    text = " ".join(pieces)
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError("OCR text exceeds page limit.")
    hits = detector.detect(text)
    analysis_response(text, hits)
    masks = set()
    for hit in hits:
        for start, end, region in offsets:
            if start < hit.end and end > hit.start:
                xs, ys = zip(*region.polygon)
                if min(xs) >= max(xs) or min(ys) >= max(ys):
                    raise ValueError("Degenerate OCR region.")
                # Mask whole affected OCR regions with a small pixel margin.
                masks.add(Mask(page, max(0, min(xs) - 2) / SCALE,
                               max(0, min(ys) - 2) / SCALE,
                               min(width, (max(xs) + 2) / SCALE),
                               min(height, (max(ys) + 2) / SCALE)))
    return text, tuple(sorted(masks, key=lambda m: (m.page, m.top, m.x0, m.bottom, m.x1))), len(hits)


def rendered_pages(data):
    inventory = extract_pdf(data)
    if not 0 < len(inventory) <= MAX_PAGES:
        raise ValueError("Unsupported page count.")
    from pypdf import PdfReader
    import pypdfium2 as pdfium

    reader = PdfReader(BytesIO(data), strict=True)
    dimensions = []
    for page in reader.pages:
        width, height = float(page.mediabox.width), float(page.mediabox.height)
        if (page.rotation != 0 or list(page.mediabox) != list(page.cropbox)
                or float(page.mediabox.left) != 0 or float(page.mediabox.bottom) != 0
                or page.get("/UserUnit", 1) != 1
                or not math.isfinite(width) or not math.isfinite(height)
                or not 0 < width <= 2000 or not 0 < height <= 2000):
            raise ValueError("Unsupported page geometry.")
        dimensions.append((width, height))
    if sum(math.ceil(w * SCALE) * math.ceil(h * SCALE) for w, h in dimensions) > MAX_PIXELS:
        raise ValueError("Raster pixel budget exceeded.")
    document = pdfium.PdfDocument(data)
    try:
        if len(document) != len(dimensions):
            raise ValueError("Renderer page count mismatch.")
        for index, (width, height) in enumerate(dimensions):
            page = document[index]
            try:
                bitmap = page.render(scale=SCALE, may_draw_forms=False)
                try:
                    image = bitmap.to_pil().convert("RGB")
                finally:
                    bitmap.close()
            finally:
                page.close()
            if image.size != (math.ceil(width * SCALE), math.ceil(height * SCALE)):
                raise ValueError("Renderer geometry mismatch.")
            yield index + 1, width, height, image
    finally:
        document.close()


def review_pdf(data, ocr, detector):
    native = extract_pdf(data)
    native_count = 0
    for page in native:
        hits = detector.detect(page.text)
        analysis_response(page.text, hits)
        native_count += len(hits)
    masks = []
    empty = []
    count = 0
    pages = 0
    for number, width, height, image in rendered_pages(data):
        text, proposals, hits = candidate_masks(ocr.recognize(image), width, height, number, detector)
        pages += 1
        if not text.strip():
            empty.append(number)
        masks.extend(proposals)
        count += hits
    return Review(hashlib.sha256(data).hexdigest(), tuple(masks), pages, tuple(empty),
                  native_count, count)


def create_reviewed_copy(data, review, approved_indices, manual_masks=()):
    if len(set(approved_indices)) != len(approved_indices) or any(
        type(index) is not int or not 0 <= index < len(review.proposals)
        for index in approved_indices
    ):
        raise ValueError("Invalid reviewed mask selection.")
    masks = tuple(review.proposals[index] for index in approved_indices) + tuple(manual_masks)
    return raster_copy(data, review.source_sha256, masks)


def audit_copy(data, known_values, ocr):
    parsed = residual_locations(data, known_values)
    needles = tuple(normalized(value) for value in known_values)
    matches = empty = 0
    for _, width, height, image in rendered_pages(data):
        regions = validate_regions(ocr.recognize(image), math.ceil(width * SCALE),
                                   math.ceil(height * SCALE))
        text = normalized(" ".join(region.text for region in regions))
        if not text:
            empty += 1
        matches += sum(needle in text for needle in needles)
    return {"parsed": parsed, "ocr_value_matches": matches, "empty_ocr_pages": empty,
            "requires_review": True, "complete_inspection": False}
