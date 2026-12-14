# Office known-value residual diagnostics

Scan bounded OOXML ZIP parts without extraction to disk. Check part names,
literal UTF-8/UTF-16 bytes, joined and space-separated parsed XML text, and
XML attribute values (including relationship targets and metadata). Detect
values split across runs. Unknown non-XML parts are counted as opaque,
not interpreted. Return aggregate counts only, never source strings or
file names. Counts across channels are not unique occurrence counts.

This is a diagnostic for explicitly known values, not an exhaustive PII
detector or security validator. It can miss alternate encodings, escaped
or fragmented attributes, compressed nested objects, images, encrypted
payloads, and identifiers absent from the known-value list. Normalization
may also produce false positives. A zero-match result never authorizes
export. Native parser isolation, stronger resource limits and a complete
format-specific allowlist remain necessary. No desktop wiring, real files
or release.
