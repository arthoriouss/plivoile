# PDF OCR review pipeline pilot

Render every supported page, including native text pages, at the same
scale and geometry used by the raster copy engine. Map detected OCR spans
back to whole intersecting regions with a small pixel margin. Count native
candidates independently; native and OCR candidate sets are not reconciled
or automatically considered equivalent. Empty OCR pages remain visible
in diagnostics. The host must explicitly select proposed masks or supply
reviewed manual rectangles. Bind the plan to the source digest.

Build the masked raster-only copy using the existing implementation.
Run a second OCR pass and parsed known-value checks. Never return export
approval: unreadable pixels, missed detections, reading-order issues,
coarse bounding regions, unmasked text and inaccessible layers remain
risks. OCR absence is not evidence of redaction completeness. Tesseract
is the first real integration smoke on Linux; the adapter interface can
accept PaddleOCR or another detector, but real Paddle integration and
Windows pipeline validation are outstanding. No production UI or release.
Synthetic fixtures only.
