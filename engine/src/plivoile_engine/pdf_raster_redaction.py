"""Experimental raster-only PDF copy. Explicit masks; never export approval."""
from dataclasses import dataclass
import hashlib
from io import BytesIO
import math

from .pdf_extract import extract_pdf, MAX_BYTES

SCALE = 2
MAX_PIXELS = 20_000_000
MAX_PAGES = 20


@dataclass(frozen=True)
class Mask:
    page: int
    x0: float
    top: float
    x1: float
    bottom: float


def pixel_bounds(mask, width, height):
    if (type(mask.page) is not int or mask.page < 1
            or not all(type(v) in (int, float) and math.isfinite(v)
                       for v in (mask.x0, mask.top, mask.x1, mask.bottom))
            or not 0 <= mask.x0 < mask.x1 <= width
            or not 0 <= mask.top < mask.bottom <= height):
        raise ValueError("Invalid mask coordinates.")
    return (math.floor(mask.x0 * SCALE), math.floor(mask.top * SCALE),
            math.ceil(mask.x1 * SCALE), math.ceil(mask.bottom * SCALE))


def raster_copy(data: bytes, source_sha256: str, masks: tuple[Mask, ...]) -> bytes:
    if hashlib.sha256(data).hexdigest() != source_sha256 or not masks:
        raise ValueError("Missing or stale mask plan.")
    inventory = extract_pdf(data)
    if not 0 < len(inventory) <= MAX_PAGES:
        raise ValueError("Unsupported page count.")
    if any(type(m.page) is not int or not 1 <= m.page <= len(inventory) for m in masks):
        raise ValueError("Invalid mask page.")
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import (DecodedStreamObject, DictionaryObject,
                               NameObject, NumberObject)
    import pypdfium2 as pdfium

    reader = PdfReader(BytesIO(data), strict=True)
    dimensions = []
    total_pixels = 0
    for page in reader.pages:
        width, height = float(page.mediabox.width), float(page.mediabox.height)
        if (page.rotation != 0 or list(page.mediabox) != list(page.cropbox)
                or float(page.mediabox.left) != 0 or float(page.mediabox.bottom) != 0
                or page.get("/UserUnit", 1) != 1
                or not math.isfinite(width) or not math.isfinite(height)
                or not 0 < width <= 2000 or not 0 < height <= 2000):
            raise ValueError("Unsupported page geometry.")
        dimensions.append((width, height))
        total_pixels += math.ceil(width * SCALE) * math.ceil(height * SCALE)
    if total_pixels > MAX_PIXELS:
        raise ValueError("Raster pixel budget exceeded.")
    for mask in masks:
        pixel_bounds(mask, *dimensions[mask.page - 1])

    writer = PdfWriter()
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
            for mask in masks:
                if mask.page == index + 1:
                    image.paste((0, 0, 0), pixel_bounds(mask, width, height))
            # Construct a new PDF from only the already masked pixels.
            # Never copy original page objects or compressed source streams.
            stream = DecodedStreamObject()
            stream.set_data(image.tobytes())
            stream.update({
                NameObject("/Type"): NameObject("/XObject"),
                NameObject("/Subtype"): NameObject("/Image"),
                NameObject("/Width"): NumberObject(image.width),
                NameObject("/Height"): NumberObject(image.height),
                NameObject("/ColorSpace"): NameObject("/DeviceRGB"),
                NameObject("/BitsPerComponent"): NumberObject(8),
            })
            image_ref = writer._add_object(stream.flate_encode())
            new_page = writer.add_blank_page(width=width, height=height)
            new_page[NameObject("/Resources")] = DictionaryObject({
                NameObject("/XObject"): DictionaryObject({NameObject("/Im0"): image_ref})
            })
            content = DecodedStreamObject()
            content.set_data(f"q {width:.8f} 0 0 {height:.8f} 0 0 cm /Im0 Do Q".encode("ascii"))
            new_page[NameObject("/Contents")] = writer._add_object(content)
    finally:
        document.close()
    output = BytesIO()
    writer.write(output)
    result = output.getvalue()
    if len(result) > MAX_BYTES:
        raise ValueError("Raster copy exceeds output limit.")
    # No text layer should exist in the newly constructed PDF.
    pages = extract_pdf(result)
    if len(pages) != len(dimensions) or any(p.text.strip() or p.has_annotations or not p.has_images for p in pages):
        raise ValueError("Unexpected raster copy structure.")
    return result
