"""Actual local PaddleOCR PDF masking smoke with native and raster inputs."""
import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
from unittest.mock import patch

from prepare_paddle import MODELS, ASSETS
from plivoile_engine.business_recognizers import business_candidates
from plivoile_engine.ocr_pilot import PaddleLocal
from plivoile_engine.pdf_extract import extract_pdf
from plivoile_engine.pdf_ocr_pipeline import (
    audit_copy, create_reviewed_copy, rendered_pages, review_pdf,
)
from plivoile_engine.pdf_raster_redaction import Mask, raster_copy
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


class Business:
    detect = staticmethod(business_candidates)


def fixture():
    writer = PdfWriter()
    page = writer.add_blank_page(width=400, height=200)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})
    })
    contents = DecodedStreamObject()
    contents.set_data(b"BT /F1 22 Tf 20 145 Td (Facture TEST-123) Tj "
                      b"0 -75 Td (TOTAL 420 EUR) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(contents)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def verify_assets(root, tier):
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    for suffix in ("det", "rec"):
        name = f"{tier}_{suffix}"
        record = manifest[name]
        if record["revision"] != MODELS[name]:
            raise RuntimeError("Unexpected OCR model revision.")
        for asset in ASSETS:
            with (root / name / asset).open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if digest != record["sha256"][asset]:
                raise RuntimeError("Unexpected OCR asset digest.")


def exercise(ocr, source, image_only):
    pages = extract_pdf(source)
    if len(pages) != 1 or bool(pages[0].text.strip()) == image_only:
        raise RuntimeError("Unexpected synthetic PDF input.")
    review = review_pdf(source, ocr, Business())
    if not review.proposals or not review.ocr_candidates or review.empty_ocr_pages:
        raise RuntimeError("No reviewed OCR candidates.")
    before = audit_copy(source, ("TEST-123",), ocr)
    if before["ocr_value_matches"] != 1:
        raise RuntimeError("Synthetic source value not recognized.")
    copy = create_reviewed_copy(source, review, tuple(range(len(review.proposals))))
    after = audit_copy(copy, ("TEST-123",), ocr)
    if after["parsed"]["matches"] or after["ocr_value_matches"]:
        raise RuntimeError("Known residual value detected.")
    if not after["requires_review"] or after["complete_inspection"]:
        raise RuntimeError("Unsafe diagnostic status.")
    if after["empty_ocr_pages"]:
        raise RuntimeError("Second OCR pass did not recognize retained content.")
    for _, _, _, image in rendered_pages(copy):
        text = " ".join(region.text for region in ocr.recognize(image))
        if "TOTAL" not in text or "420" not in text:
            raise RuntimeError("Unselected public content not recovered.")
    return {"input": "raster" if image_only else "native",
            "ocr_candidates": review.ocr_candidates,
            "mask_proposals": len(review.proposals),
            "known_residual_matches": after["ocr_value_matches"],
            "requires_review": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--tier", choices=("small", "medium"), required=True)
    args = parser.parse_args()
    root = args.directory
    verify_assets(root, args.tier)
    source = fixture()
    scanned = raster_copy(source, hashlib.sha256(source).hexdigest(),
                          (Mask(1, 380, 185, 390, 195),))
    with patch("socket.socket.connect", side_effect=RuntimeError("Network disabled.")), patch(
        "socket.socket.connect_ex", side_effect=RuntimeError("Network disabled.")
    ):
        ocr = PaddleLocal(root / (args.tier + "_det"), root / (args.tier + "_rec"), args.tier)
        reports = [exercise(ocr, source, False), exercise(ocr, scanned, True)]
    print(json.dumps({"tier": args.tier, "results": reports,
                      "note": "Synthetic smoke only, not a privacy guarantee."}, indent=2))


if __name__ == "__main__":
    main()
