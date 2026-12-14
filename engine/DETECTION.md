# French detection: experimental baseline

This increment implements deterministic candidate rules and a common evaluation
function for future local NLP backends. It is not connected to the desktop.

## Current result

On the original 12 synthetic cases, the experimental Python rules produce
7 exact category/value matches, 1 false positive and 3 misses. The original
TypeScript baseline has 7 matches, 2 false positives and 3 misses. Suppressing
the nested SIREN candidate inside a SIRET accounts for the difference.
Unlabeled numeric references remain ambiguous and must be reviewed.

These are unique category/value counts per case, not occurrence-level or
document-level confidentiality metrics. The corpus is too small to estimate
real-world accuracy. No general French NER has been implemented.

## Next experiments

- Compare a local Presidio configuration and a French spaCy model against
  the same corpus, then evaluate GLiNER and additional French models.
- Expand the synthetic dataset with separate development and holdout sets,
  exact occurrence offsets, ambiguous identifiers, accounting contexts,
  Unicode variants and negative cases.
- Record model and dependency versions, licenses, checksums, RAM usage,
  latency, precision, recall and document-level missed occurrences.
- Keep models pinned and local. No implicit downloads or API calls during
  document processing. Do not silently fall back if a required detector fails.
- Resolve conflicts before applying replacements; validation and export
  remain independent from candidate detection.

No NLP dependency, model weights, installer or updater change is included in
this increment.
