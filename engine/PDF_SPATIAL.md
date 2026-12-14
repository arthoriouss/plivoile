# PDF spatial and residual diagnostics

Use optional pdfplumber 0.11.11 for native word boxes in top-origin PDF
points. Reject rotated/nonzero-origin pages in this initial pilot. The
word boxes are not a rendered-pixel map or guaranteed glyph bounds.
Search explicitly supplied original values, with NFC/case/whitespace
normalization, in parsed page text and selected metadata, annotation and
form fields. Return counts and locations, not original values.

Absence of matches NEVER means safe export: images, alternate encodings,
embedded objects, hidden layers, actions, attachments, incremental history,
uninspected metadata and fragmented text may retain data. The diagnostic
always requires review. No PDF rewriting, redaction, OCR integration or
release. Synthetic tests only; parser process isolation remains required.
