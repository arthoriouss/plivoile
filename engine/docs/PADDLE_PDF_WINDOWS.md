# Windows PaddleOCR PDF integration pilot

Provision the existing pinned PP-OCRv6 Small and Medium models and
verify the recorded asset digests. Run actual CPU inference on Windows
with the Python socket guard. Test one generated native PDF and its
raster-only derivative. Map detected OCR candidates to masks, create a
new raster copy, and run independent parsed and second OCR diagnostics.
Require recognition of the known source value before masking, no known
match afterward, and recovery of unselected public text. These are
synthetic smoke assertions, not a general privacy or fidelity guarantee.

Use the PDF raster environment's Pillow pin, not the previous OCR-only
pin. Dependency compatibility on Windows remains subject to CI.
No production UI, native-process network sandbox, real documents,
automatic export approval or release.
