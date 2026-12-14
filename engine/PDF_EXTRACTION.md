# Native PDF extraction pilot

Optional pypdf 7.3.1 (BSD-3-Clause). Read-only native page text, flags for
empty text, image objects and annotations. Image presence is an OCR review
signal even when text is also present. The page number is a locator, not
a spatial redaction coordinate. Strict parsing rejects encrypted PDFs.
Input, page count and extracted text limits are not decompression or
process memory limits. Parsing untrusted PDF documents in production
requires resource isolation, complete object inventory and security review.
Images, forms, metadata, attachments, annotations and hidden layers are
not sanitized or fully inspected. No rasterization, OCR, masking, export
or authorization. Tests create synthetic PDFs in memory. Dependency hashes
are resolved per CI run; no production dependency changes.
