# Plivoile Privacy Benchmark

## Version fr-synthetic-v1

This offline benchmark contains 48 independently specified synthetic text
cases, split into 24 development and 24 public holdout cases. Both splits
contain easy, medium and hard cases across contact, legal, audit, accounting,
banking, payroll, OCR-like text and negative controls. Eleven annotation categories
cover people, organizations, addresses, contact details, legal and banking
identifiers, document references and employee IDs.

The corpus is generated in memory from invented strings. It contains no client
records. It intentionally includes repeated identities, mixed case, missing
titles, Unicode combining marks, non-breaking spaces, non-French IBANs,
line breaks in OCR-like text, ambiguous numeric references and financial
amounts that the selected policy preserves. Policy matters: references marked
public in negative cases are not intrinsically safe in another context.

## Running

From the engine directory in PowerShell, with the locked uv environment:

```powershell
$env:PYTHONPATH = "src"
uv run --locked --offline python -m plivoile_engine.benchmark --split dev
uv run --locked --offline python -m plivoile_engine.benchmark --split holdout
```

On POSIX, prefix the command with `PYTHONPATH=src`. Use `--split all` for a
combined diagnostic report, not a held-out evaluation. The CLI currently
evaluates FrenchRules only. Future adapters can call the same benchmark
function with any Detector implementing the existing contract.

## Scoring

- Exact micro precision, recall and F1 use unique (start, end, category)
  predictions. Repeated mentions at different offsets count separately.
- Boundary-only scores ignore category; duplicates are reported separately.
- Macro F1 averages the exact F1 of categories with gold support. Predicted-only
  categories still contribute false positives to micro metrics.
- Candidate coverage measures whether the union of detected spans covers each
  annotated entity in full. Document coverage counts sensitive documents with
  every annotated occurrence covered; negative document false alarms are separate.
- Reports break down exact scores by category, difficulty and domain.
- Undefined ratios are null, not zero or perfect scores.
- Timing measures detector calls only, excluding initialization, validation and
  reporting. RAM and cold-start performance require a separate controlled run.

Coverage is a detector-level proxy, not a leakage test on exported files.
Overly broad spans may cover all annotations while destroying useful data.
Neither exact scores nor coverage certify confidentiality or export safety.

## Benchmark discipline

Use development cases for threshold selection and debugging. Keep the public
holdout fixed across comparisons; do not tune against its results. Because the
holdout is public and the corpus is small and manually constructed, it is not
a blind or representative test. Build an independently authored, private
synthetic holdout before claiming generalization. Version any new corpus and
publish detector/model versions, thresholds, policy, hardware and metrics.
Do not commit real client data or print document contents.

This increment does not evaluate Office packages, OCR engines, restoration,
actual export leakage or real-world accuracy. Those need independent suites
with document-level invariants, residual-content checks and restoration tests.

## Version fr-synthetic-v2-pilot

See [BENCHMARK_V2.md](BENCHMARK_V2.md) for the new independent scenarios,
robustness suites, annotation policy and limitations. Version v1 remains
the default and its corpus and metrics are unchanged.
