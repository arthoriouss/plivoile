# DOCX read-only inventory

Targeted standard-library OOXML prototype. It inspects paragraph text across
runs, tables, headers, footers, footnotes, endnotes and comments, including
deleted text and field instruction text. Nested text boxes have separate
paragraphs. Part and paragraph indices are local locators, not replacement
coordinates. No external relationship is followed; no archive is extracted
to disk and no original bytes are rewritten.

This does not reconstruct the rendered document or guarantee exhaustive
extraction. Field attributes, tracked-change metadata, custom XML, images,
embedded objects, relationships, alternate content and other package data
remain unhandled. The inventory flags uninspected parts, but even inspected
parts are partial. No export or confidentiality authorization. Python-docx
compatibility and reversible run-level editing are future work. Fixtures
are generated in memory; no client files.
