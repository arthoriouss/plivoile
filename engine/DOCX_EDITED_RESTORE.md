# Edited DOCX restoration pilot

Verify the original snapshot, exact baseline copy and original edit plan,
then restore only exact known opaque tokens in supported text runs of the
edited copy. Preserve surrounding edits. Reject missing, duplicated,
unknown, malformed and cross-part-moved markers; no fuzzy matching.
Token counts per part are a conservative check, not a proof of semantic
identity: swaps or moves inside a part may remain ambiguous. This is not a
general three-way merge. Explicit human review is still required. Complex
runs, revisions, other package content and Office layout fidelity are
not comprehensively supported. The snapshot and mapping remain sensitive
local memory. No UI, persistent vault integration or export approval.
Synthetic fixtures only.
