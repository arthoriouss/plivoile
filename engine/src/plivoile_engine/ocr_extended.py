"""POB extension: authored synthetic layouts, paired image degradations."""
import argparse
from dataclasses import dataclass
import hashlib
from io import BytesIO
import json
from pathlib import Path
from time import perf_counter

from .ocr_pilot import PaddleLocal, TesseractLocal, error_rates

CORPUS_VERSION = "pob-layout-pilot-v1"
VARIANTS = ("clean", "low-resolution", "blur", "faded-jpeg")
WIDTH, HEIGHT = 1200, 900


@dataclass(frozen=True)
class Line:
    x: int
    y: int
    text: str
    sensitive: tuple[str, ...] = ()


def layouts():
    return (
        ("invoice", (
            Line(40, 30, "FACTURE DE SIMULATION"),
            Line(40, 95, "Fournisseur : Maison du Halo Fictive", ("Maison du Halo Fictive",)),
            Line(670, 95, "Facture : INV-Z-271", ("INV-Z-271",)),
            Line(40, 145, "Adresse : 42 rue des Brumes", ("42 rue des Brumes",)),
            Line(670, 145, "Date : 15/01/2027"),
            Line(40, 240, "Désignation"), Line(670, 240, "Montant EUR"),
            Line(40, 290, "Prestation fictive"), Line(670, 290, "420,00"),
            Line(40, 350, "Total TTC"), Line(670, 350, "504,00"),
        )),
        ("payroll", (
            Line(40, 30, "BULLETIN DE SIMULATION"),
            Line(40, 95, "Salariée : Mira Songeval", ("Mira Songeval",)),
            Line(40, 145, "Matricule : RH-Z-812", ("RH-Z-812",)),
            Line(40, 195, "Née le 3 mars 1985", ("3 mars 1985",)),
            Line(40, 245, "NIR : 0 00 00 00 000 000 00", ("0 00 00 00 000 000 00",)),
            Line(40, 340, "Brut EUR 2 300,00"), Line(650, 340, "Net EUR 1 800,00"),
        )),
        ("bank", (
            Line(40, 30, "RELEVE BANCAIRE FICTIF"),
            Line(40, 100, "Titulaire : Atelier du Rêve Inventé", ("Atelier du Rêve Inventé",)),
            Line(40, 150, "IBAN : FR00 0000 0000 0000 0000 0000 001",
                 ("FR00 0000 0000 0000 0000 0000 001",)),
            Line(40, 250, "Libellé"), Line(820, 250, "Crédit"),
            Line(40, 300, "Virement VIR-Z-901", ("VIR-Z-901",)), Line(820, 300, "540,00"),
        )),
        ("audit", (
            Line(40, 30, "NOTE DE CIRCULARISATION"),
            Line(40, 100, "Dossier : CIRC-Z-403", ("CIRC-Z-403",)),
            Line(40, 170, "Préparé par : Nils Briseplume", ("Nils Briseplume",)),
            Line(40, 240, "Contact : audit-z@example.invalid", ("audit-z@example.invalid",)),
            Line(40, 310, "Téléphone : 01 00 00 00 00", ("01 00 00 00 00",)),
            Line(40, 420, "Seuil de contrôle : 40 000 EUR"),
        )),
        ("ledger", (
            Line(40, 30, "JOURNAL AUXILIAIRE"),
            Line(40, 120, "401000"), Line(220, 120, "Moulin des Ailes Fictif", ("Moulin des Ailes Fictif",)),
            Line(800, 120, "AC-Z-305", ("AC-Z-305",)),
            Line(40, 190, "607000"), Line(800, 190, "AC-Z-305", ("AC-Z-305",)),
            Line(40, 260, "Débit total : 850,00 EUR"),
        )),
        ("contract", (
            Line(40, 30, "CONVENTION DE TEST"),
            Line(40, 110, "Le mandant, Alix Ventclair,", ("Alix Ventclair",)),
            Line(40, 160, "représente les Jardins du Ciel Fictifs.", ("Jardins du Ciel Fictifs",)),
            Line(40, 240, "Référence interne : CONT-Z-822", ("CONT-Z-822",)),
            Line(40, 320, "Signature au 1er avril 2027"),
        )),
        ("correspondence", (
            Line(40, 30, "COURRIER DE SIMULATION"),
            Line(650, 100, "Lina Montélune", ("Lina Montélune",)),
            Line(650, 150, "8 avenue des Nuages", ("8 avenue des Nuages",)),
            Line(650, 200, "00000 Cité Fictive", ("00000 Cité Fictive",)),
            Line(40, 340, "Merci de confirmer le rendez-vous."),
            Line(40, 400, "Courriel : retour-z@example.invalid", ("retour-z@example.invalid",)),
        )),
        ("negative", (
            Line(40, 30, "EXEMPLE PUBLIC DE COMPTABILITE"),
            Line(40, 100, "Compte général 411000"),
            Line(40, 150, "Date de clôture : 31/12/2026"),
            Line(40, 200, "TVA 20 %"),
            Line(40, 250, "Total TTC 120 EUR"),
        )),
    )


def normalized(text):
    return " ".join(text.split())


def bbox(region):
    xs, ys = zip(*region.polygon)
    return min(xs), min(ys), max(xs), max(ys)


def union_coverage(target, boxes):
    """Exact union of axis-aligned box intersections, not polygon/glyph IoU."""
    x0, y0, x1, y1 = target
    area = (x1 - x0) * (y1 - y0)
    if area <= 0:
        raise ValueError("Invalid reference box.")
    clipped = []
    for a, b, c, d in boxes:
        rect = (max(a, x0), max(b, y0), min(c, x1), min(d, y1))
        if rect[0] < rect[2] and rect[1] < rect[3]:
            clipped.append(rect)
    xs = sorted({x for a, _, c, _ in clipped for x in (a, c)})
    covered = 0
    for left, right in zip(xs, xs[1:]):
        intervals = sorted((b, d) for a, b, c, d in clipped if a <= left and c >= right)
        length = 0
        cursor = y0
        for start, end in intervals:
            if end > cursor:
                length += end - max(start, cursor)
                cursor = end
        covered += (right - left) * length
    return covered / area


def render(lines, font_path, variant):
    from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

    image = Image.new("RGB", (WIDTH, HEIGHT), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(font_path), 25)
    gold = []
    for line in lines:
        draw.text((line.x, line.y), line.text, fill="black", font=font)
        for value in line.sensitive:
            start = line.text.index(value)
            left = line.x + font.getlength(line.text[:start])
            right = line.x + font.getlength(line.text[:start + len(value)])
            _, top, _, bottom = draw.textbbox((line.x, line.y), line.text, font=font)
            gold.append((value, (left, top, right, bottom)))
    if variant == "low-resolution":
        image = image.resize((WIDTH // 2, HEIGHT // 2), Image.Resampling.BILINEAR)
        image = image.resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)
    elif variant == "blur":
        image = image.filter(ImageFilter.GaussianBlur(1.7))
    elif variant == "faded-jpeg":
        image = ImageEnhance.Contrast(image).enhance(0.35)
        buffer = BytesIO()
        image.save(buffer, format="JPEG", quality=20)
        image = Image.open(BytesIO(buffer.getvalue())).convert("RGB")
    elif variant != "clean":
        raise ValueError("Unknown image variant.")
    return image, gold


def verify_model(root, tier):
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    for suffix in ("det", "rec"):
        name = f"{tier}_{suffix}"
        for asset in ("inference.json", "inference.pdiparams", "inference.yml"):
            actual = hashlib.sha256((root / name / asset).read_bytes()).hexdigest()
            if actual != manifest[name]["sha256"][asset]:
                raise ValueError("Unexpected local OCR asset digest.")


def evaluate(engine, font):
    reports = {}
    for variant in VARIANTS:
        counts = {"images": 0, "gold_occurrences": 0, "exact_local_values": 0,
                  "box_coverage_at_least_90pct": 0, "text_and_box_recovered": 0,
                  "cer_sum": 0.0, "wer_sum": 0.0, "seconds": 0.0}
        for _, lines in layouts():
            image, gold = render(lines, font, variant)
            started = perf_counter()
            regions = engine.recognize(image)
            counts["seconds"] += perf_counter() - started
            expected = " ".join(line.text for line in sorted(lines, key=lambda l: (l.y, l.x)))
            actual = " ".join(region.text for region in regions)
            errors = error_rates(expected, actual)
            counts["cer_sum"] += errors["cer"]
            counts["wer_sum"] += errors["wer"]
            counts["images"] += 1
            for value, box in gold:
                local = []
                for region in regions:
                    a, b, c, d = bbox(region)
                    if a < box[2] and c > box[0] and b < box[3] and d > box[1]:
                        local.append(region)
                local.sort(key=lambda r: bbox(r)[0])
                text_ok = normalized(value) in normalized(" ".join(r.text for r in local))
                spatial_ok = union_coverage(box, [bbox(r) for r in local]) >= 0.9
                counts["gold_occurrences"] += 1
                counts["exact_local_values"] += int(text_ok)
                counts["box_coverage_at_least_90pct"] += int(spatial_ok)
                counts["text_and_box_recovered"] += int(text_ok and spatial_ok)
        counts["mean_cer"] = counts.pop("cer_sum") / counts["images"]
        counts["mean_wer"] = counts.pop("wer_sum") / counts["images"]
        reports[variant] = counts
    return reports


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--tesseract", type=Path)
    parser.add_argument("--model-directory", type=Path)
    parser.add_argument("--tier", choices=("small", "medium"), default="small")
    args = parser.parse_args()
    if args.tesseract and not args.model_directory:
        name = "tesseract-fra"
        engine = TesseractLocal(args.tesseract)
        reports = evaluate(engine, args.font)
    elif args.model_directory and not args.tesseract:
        from unittest.mock import patch

        root = args.model_directory
        verify_model(root, args.tier)
        name = "pp-ocrv6-" + args.tier
        with patch("socket.socket.connect", side_effect=RuntimeError("Network disabled.")), patch(
            "socket.socket.connect_ex", side_effect=RuntimeError("Network disabled.")
        ):
            engine = PaddleLocal(root / (args.tier + "_det"), root / (args.tier + "_rec"), args.tier)
            reports = evaluate(engine, args.font)
    else:
        parser.error("Choose exactly one OCR engine.")
    print(json.dumps({"corpus_version": CORPUS_VERSION, "engine": name,
                      "authored_layouts": len(layouts()), "variants": reports,
                      "note": "Paired synthetic images; known-value local text and rectangular coverage are diagnostic, not end-to-end privacy recall."},
                     indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
