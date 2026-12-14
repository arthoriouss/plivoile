# XLSX reversible copy pilot

This narrow in-memory experiment edits explicitly approved whole inline
string cells, identified by worksheet part and cell reference, with an
expected old value and a constrained opaque token. Formula cells, shared
strings and rich strings are rejected rather than guessed. Hidden sheets
are not skipped. It validates the package before and after the edit.
Original bytes remain unchanged. The restoration snapshot contains the
original bytes separately and binds them to the exact copy SHA256; edited
copies are rejected, and successful restoration is byte-identical.

The snapshot is sensitive plaintext held in memory, not a vault format.
It must never be serialized or sent with a copy. No encrypted persistence,
three-way merge or desktop exposure. XML serialization can affect prefix
and formatting details; compatibility with real Office packages needs
validation. Unselected and uninspected parts can still contain sensitive
information, including shared strings and metadata. No safe-export claim.
Only synthetic test fixtures; no document logging or release.
