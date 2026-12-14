# DOCX reversible text-run pilot

Explicit code-point spans, expected old values, and opaque replacement tokens
in simple direct text runs. Cross-run spans are supported, and the token
inherits the first affected run's style. Unsupported selected paragraphs
(fields, revisions, tabs, hyperlinks, drawing content) are rejected. No
layout fidelity or exhaustive inspection guarantee. Original bytes are
held separately in a sensitive in-memory snapshot, bound to the exact copy
digest. Restoration of an unchanged copy is byte-identical; edited copies
are rejected. This is not a vault format: never serialize the snapshot or
send it with the copy. Remaining XML, package metadata and embedded objects
can contain residual data. No safe export, desktop integration, three-way
restoration or release. Synthetic fixtures only.
