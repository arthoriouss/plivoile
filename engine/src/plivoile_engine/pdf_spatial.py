"""Read-only native PDF word coordinates and residual-value diagnostics."""
from dataclasses import dataclass
from io import BytesIO
import math
import unicodedata

from .pdf_extract import MAX_BYTES, MAX_PAGES, MAX_TEXT_CHARS, extract_pdf


@dataclass(frozen=True)
class WordBox:
    page: int
    text: str
    x0: float
    top: float
    x1: float
    bottom: float


def word_boxes(data: bytes) -> tuple[WordBox, ...]:
    # Reuse the initial input/parser checks. These are not sandbox limits.
    extract_pdf(data)
    import pdfplumber

    result = []
    chars = 0
    with pdfplumber.open(BytesIO(data)) as pdf:
        if len(pdf.pages) > MAX_PAGES:
            raise ValueError("PDF page limit exceeded.")
        for number, page in enumerate(pdf.pages, 1):
            # pdfplumber uses top-origin coordinates in the page bbox,
            # measured in PDF points. Refuse nonzero-origin pages for now.
            left, top, right, bottom = page.bbox
            if left != 0 or top != 0 or page.rotation != 0:
                raise ValueError("Unsupported page origin or rotation.")
            for item in page.extract_words():
                x0, y0, x1, y1 = (float(item[key]) for key in ("x0", "top", "x1", "bottom"))
                if not all(math.isfinite(n) for n in (x0, y0, x1, y1)):
                    raise ValueError("Invalid word coordinates.")
                if not 0 <= x0 < x1 <= right or not 0 <= y0 < y1 <= bottom:
                    raise ValueError("Word outside page bounds.")
                text = item["text"]
                if not isinstance(text, str) or not text:
                    raise ValueError("Invalid word text.")
                chars += len(text)
                if chars > MAX_TEXT_CHARS:
                    raise ValueError("PDF word text limit exceeded.")
                result.append(WordBox(number, text, x0, y0, x1, y1))
    return tuple(result)


def normalized(text):
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def residual_locations(data: bytes, values: tuple[str, ...]) -> dict:
    """Find known source values in selected parsed channels; never approve export."""
    pages = extract_pdf(data)
    if not values or any(not isinstance(value, str) or not normalized(value) for value in values):
        raise ValueError("Nonempty residual search values required.")
    needles = tuple(normalized(value) for value in values)
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data), strict=True)
    channels = [("page-text", p.number, p.text) for p in pages]
    for value in (reader.metadata or {}).values():
        if isinstance(value, str):
            channels.append(("metadata", None, value))
    for number, page in enumerate(reader.pages, 1):
        for reference in page.get("/Annots", []):
            annot = reference.get_object()
            for key in ("/Contents", "/T", "/Subj", "/V", "/TU"):
                value = annot.get(key)
                if isinstance(value, str):
                    channels.append(("annotation", number, value))
            action = annot.get("/A")
            if action is not None:
                uri = action.get_object().get("/URI")
                if isinstance(uri, str):
                    channels.append(("annotation-action", number, uri))
    for field in (reader.get_fields() or {}).values():
        for key in ("/T", "/V", "/DV", "/TU"):
            value = field.get(key)
            if isinstance(value, str):
                channels.append(("form-field", None, value))
    counts = {}
    for channel, page, content in channels:
        haystack = normalized(content)
        count = sum(needle in haystack for needle in needles)
        if count:
            key = (channel, page)
            counts[key] = counts.get(key, 0) + count
    return {
        "matches": [{"channel": channel, "page": page, "value_matches": count}
                    for (channel, page), count in counts.items()],
        "pages_requiring_ocr_review": [p.number for p in pages if p.needs_ocr_review],
        "requires_review": True,
        "complete_inspection": False,
    }
