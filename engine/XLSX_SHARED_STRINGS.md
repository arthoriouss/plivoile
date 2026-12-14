# Shared and rich XLSX string edits

Explicit whole shared-string replacement requires the original text, table
index and every worksheet/cell reference. Scan all worksheet XML parts,
including unlinked and hidden sheets; reject stale or partial reference
plans. The shared table itself is rewritten so the old text is not retained
as an orphaned entry there. Simple rich runs preserve their structure;
the token takes the first run's style. Unsupported phonetic or other
content is rejected. Formula references to an edited entry are refused.

The original snapshot remains separate and sensitive. Restore unchanged
copies byte-for-byte with the existing digest-bound function. Inline rich
strings and more complex layout fidelity are still outstanding. Unknown
parts and repeated values outside the edited entry can retain sensitive
data. No safe-export claim, vault persistence or desktop wiring.
Synthetic tests only.
