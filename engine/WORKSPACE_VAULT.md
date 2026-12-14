# Encrypted workspace snapshot pilot

A separate versioned binary envelope protects an original byte snapshot and
its exact pseudonymized-copy SHA256 with Web Crypto AES-256-GCM, random
16-byte salt, 12-byte nonce and PBKDF2-SHA256 (600,000 iterations), matching
the existing password derivation convention. The format is not a migration
of PLIVOILE1; legacy functions remain unchanged. The encrypted payload
contains both original and copy digests and original bytes. Wrong password,
altered ciphertext or altered copy fail closed. Bound input sizes.

No storage path, automatic persistence, UI command, export authorization
or modified-copy restoration in this increment. The envelope is sensitive
even when encrypted and must stay local. Memory clearing is best effort
only; JavaScript cannot guarantee erasure. A workspace manager, atomic
local persistence, password lifecycle and recovery UX remain outstanding.
Synthetic tests only. No new dependencies or release.
