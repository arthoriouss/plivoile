# POB layout pilot

Eight authored synthetic layouts (invoice, payroll, bank, audit, ledger,
contract, correspondence and negative control), each rendered in four
paired conditions: clean, reduced resolution, blur and faded JPEG.
32 images per OCR engine, not 32 independent documents. Run Tesseract
French and pinned PP-OCRv6 Small and Medium on the same images in Linux
CPU CI. No external image input or OCR text in reports.

Report page-level whitespace-normalized mean CER/WER, occurrence-level
exact known-value recovery within overlapping OCR regions, rectangular
union coverage of the authored value box at 90%, and their intersection.
The box metric is not polygon IoU or proof of character-level localization;
known-value recovery uses gold coordinates and does not measure general
NLP detection or redaction quality. Reading order can affect page CER/WER.
The layouts remain simplistic, public and synthetic. More varied fonts,
actual layout complexity, skew, scans and independent gold review are
needed. No selection of production OCR, Windows validation or safe export.
