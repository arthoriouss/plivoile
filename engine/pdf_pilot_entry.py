"""Fixed synthetic PDF OCR preview. No document paths from the UI."""
from base64 import b64encode
from contextlib import redirect_stdout
from dataclasses import asdict
from io import BytesIO
import json
from pathlib import Path
import sys
from unittest.mock import patch

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root / "src"))
sys.path.insert(0, str(root / "experiments"))


def preview(directory):
    from paddle_pdf_integration import fixture, verify_assets, Business
    from plivoile_engine.ocr_pilot import PaddleLocal
    from plivoile_engine.pdf_ocr_pipeline import review_pdf, rendered_pages

    verify_assets(directory, "small")
    source = fixture()
    with patch("socket.socket.connect", side_effect=RuntimeError("Network disabled.")), patch(
        "socket.socket.connect_ex", side_effect=RuntimeError("Network disabled.")
    ):
        ocr = PaddleLocal(directory / "small_det", directory / "small_rec", "small")
        review = review_pdf(source, ocr, Business())
        if not review.proposals or review.empty_ocr_pages or len(review.proposals) > 100:
            raise ValueError("Synthetic OCR preview unavailable.")
        pages = list(rendered_pages(source))
    _, width, height, image = pages[0]
    if len(pages) != 1 or width != 400 or height != 200:
        raise ValueError("Unexpected synthetic page.")
    stream = BytesIO()
    image.save(stream, format="PNG")
    return {"width": int(width), "height": int(height),
            "png": b64encode(stream.getvalue()).decode("ascii"),
            "masks": [asdict(mask) for mask in review.proposals]}


if __name__ == "__main__":
    try:
        if len(sys.argv) != 2:
            raise ValueError()
        with redirect_stdout(sys.stderr):
            payload = preview(Path(sys.argv[1]).resolve(strict=True))
        encoded = json.dumps(payload, allow_nan=False, separators=(",", ":"))
        if len(encoded) > 1_048_576:
            raise ValueError()
        print(encoded)
    except Exception as error:
        # Only the exception class, never paths, text or model diagnostics.
        print("Synthetic OCR preview failed: " + type(error).__name__, file=sys.stderr)
        raise SystemExit(1) from None
