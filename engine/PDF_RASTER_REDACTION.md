# Raster-only PDF copy pilot

Use pypdfium2 5.15.2 (BSD-3-Clause/Apache-2.0 and bundled dependency
licenses), Pillow and pypdf. Render supported unrotated pages at 144 DPI,
apply explicit source-digest-bound rectangles in pixel memory with outward
rounding, and construct a fresh PDF from losslessly compressed RGB pixels
only. No original PDF objects, text layer, annotations, attachments or
metadata are copied. Source bytes remain untouched. Geometry and pixel
budgets are conservative; unsupported geometry is rejected.

This is destructive visual masking in a new copy, not reversible editing
of the PDF structure. It loses searchable text, forms, vector fidelity and
may omit interactive appearances. Known-value parsed text checks and
pixel assertions on synthetic examples do not prove complete coverage:
unmasked pixels may contain confidential data. OCR review and human
approval of every region are prerequisites. No authorization to export,
UI or real files. Native renderer process isolation and license/security
review remain outstanding. Model and application behavior unchanged.
