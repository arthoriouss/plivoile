# XLSX read-only inventory

First targeted OOXML prototype, standard library only. It inventories worksheet
names and visibility (including veryHidden), coordinates, shared and inline
rich text, formula source and cached values separately. It never evaluates
formulas, follows external relationships, extracts files to disk, or rewrites
a workbook. Bounds and XML restrictions reject some valid packages intentionally.

This is not a complete extraction or safe export: comments, drawings,
charts, embedded files, metadata, defined names, styles, hyperlink targets,
formula attributes, unsupported XML constructs and other residual content
need separate inspection. Uninspected package parts are reported locally,
not logged; even inspected parts are only partially interpreted. No claim
of preservation or confidentiality. All tests generate fictional bytes in
memory; no real workbook or desktop wiring. openpyxl evaluation is deferred
until a broader compatibility layer is justified.
