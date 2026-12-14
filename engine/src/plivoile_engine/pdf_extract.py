"""Experimental native PDF text inventory; never an export approval."""
from dataclasses import dataclass
from io import BytesIO

MAX_BYTES = 5 * 1024 * 1024
MAX_PAGES = 100
MAX_TEXT_CHARS = 100_000


@dataclass(frozen=True)
class PdfPage:
    number: int
    text: str
    needs_ocr_review: bool
    has_images: bool
    has_annotations: bool


def extract_pdf(data: bytes) -> tuple[PdfPage, ...]:
    if len(data) > MAX_BYTES or not data.startswith(b"%PDF-"):
        raise ValueError("Unsupported PDF input.")
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data), strict=True)
    if reader.is_encrypted:
        raise ValueError("Encrypted PDFs are not supported.")
    if len(reader.pages) > MAX_PAGES:
        raise ValueError("PDF page limit exceeded.")
    result = []
    chars = 0
    for number, page in enumerate(reader.pages, 1):
        text = page.extract_text()
        chars += len(text)
        if chars > MAX_TEXT_CHARS:
            raise ValueError("PDF text limit exceeded.")
        images = bool(len(page.images))
        annotations = bool(page.get("/Annots"))
        # A text layer alone is not evidence that every image is covered.
        result.append(PdfPage(number, text, not text.strip() or images, images, annotations))
    return tuple(result)
