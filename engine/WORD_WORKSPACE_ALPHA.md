# Authenticated Word workspace pilot

Connect the existing advanced Word text-run edits and edited-copy
restoration to an experimental authenticated encrypted envelope.
Use cryptography 51.0.1 AES-256-GCM, random salt and nonce, and
PBKDF2-SHA256 at 600,000 iterations. Encrypt the original bytes, original
and exact baseline digests and complete approved edit plan together.
Restore only after authentication and baseline verification. Unchanged
copies restore byte-for-byte; edited copies use the conservative exact
token mechanism. A known-value residual diagnostic accompanies creation.

PLIVOILEWORD1 is a separate format, not compatible with PLIVOILEW1 or
the legacy mission vault. It is not yet a desktop persistence format.
No general three-way merge, exhaustive leak check, password recovery,
memory erasure guarantee or export approval. Only synthetic tests,
no real documents or release. Dependency and format review needed
before adopting this pilot in the UI.
