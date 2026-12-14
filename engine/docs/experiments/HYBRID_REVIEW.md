# Hybrid review policy v1

The category routing hypothesis prefers deterministic rules for structured
identifiers, business recognizers for business fields, and GLiNER for
linguistic entities. It does not compare model confidence values across
models or assume they are calibrated. Every other candidate remains visible
for review. Exact duplicates consolidate provenance; overlapping spans
are grouped without inventing a replacement, selecting a winning identity
or merging adjacent independent entities.

The benchmark adds two diagnostic configurations: all candidates after
deduplication and the preferred subset. The latter is not an export path.
Compare coverage losses and false positives against the raw unions.
The policy was designed after observing prior public benchmark results;
it is exploratory and not a blind validation. Freeze the policy before
evaluating a new independent corpus. No thresholds are optimized here.

No desktop integration or authorization to disclose. Detector failures
propagate. A separate export policy and human review remain necessary.
