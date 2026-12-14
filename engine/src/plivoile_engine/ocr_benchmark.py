"""POB pilot: generated images only; aggregate metrics, no OCR text output."""
import argparse
import json
from pathlib import Path
from time import perf_counter

from .ocr_pilot import PaddleLocal, TesseractLocal, error_rates
from .detection import FrenchRules
from .business_recognizers import business_candidates


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--tesseract", type=Path)
    parser.add_argument("--det-model", type=Path)
    parser.add_argument("--rec-model", type=Path)
    parser.add_argument("--tier", choices=("small", "medium", "tiny"), default="small")
    args = parser.parse_args()
    from PIL import Image, ImageDraw, ImageFont

    if args.tesseract and not (args.det_model or args.rec_model):
        engine = TesseractLocal(args.tesseract)
        name = "tesseract-fra"
    elif args.det_model and args.rec_model and not args.tesseract:
        engine = PaddleLocal(args.det_model, args.rec_model, args.tier)
        name = "pp-ocrv6-" + args.tier
    else:
        parser.error("Choose exactly one local OCR engine.")
    cases = (
        "Facture INV-834\nTotal TTC : 120,00 EUR",
        "Matricule RH-42\nNée le 3 mars 1985",
        "Contact : test@example.invalid\nTéléphone : 06 00 00 00 00",
        "Adresse : 42 rue des Brumes\nDossier AB-205",
    )
    metrics = []
    gold_total = recovered = 0
    elapsed = 0
    font = ImageFont.truetype(str(args.font), 32)
    for expected in cases:
        for angle in (0, 3):
            image = Image.new("RGB", (1100, 300), "white")
            ImageDraw.Draw(image).multiline_text((40, 35), expected, font=font, fill="black", spacing=16)
            if angle:
                image = image.rotate(angle, fillcolor="white")
            started = perf_counter()
            regions = engine.recognize(image)
            elapsed += perf_counter() - started
            actual = " ".join(region.text for region in regions)
            metrics.append(error_rates(expected, actual))
            def values(text):
                return {(hit.kind, text[hit.start:hit.end]) for hit in
                        [*FrenchRules().detect(text), *business_candidates(text)]}
            gold = values(expected)
            gold_total += len(gold)
            recovered += len(gold & values(actual))
    report = {"engine": name, "images": len(metrics),
              "mean_cer": sum(m["cer"] for m in metrics)/len(metrics),
              "mean_wer": sum(m["wer"] for m in metrics)/len(metrics),
              "rule_detectable_values": gold_total, "rule_values_recovered": recovered,
              "inference_seconds": elapsed,
              "note": "Four synthetic texts, two rotations each. Rule-recoverable value metric is not full PII recall or spatial coverage."}
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
