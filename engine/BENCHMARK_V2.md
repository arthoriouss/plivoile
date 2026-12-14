# PPB v2 pilot

This increment introduces 64 new manually specified synthetic scenarios:
32 development and 32 public holdout. Eight domains are represented with
four cases each per split, one per difficulty (easy, medium, hard, expert).
There are 14 annotation categories: the 11 from v1, plus LOC, DOB and NIR.

Four deterministic robustness suites derive one variant from each core case:

- Unicode: NFD normalization and a supplementary-plane character prefix.
- Uppercase: case changes, with rebuilt offsets.
- Spacing: narrow nonbreaking spaces, including within annotated entities.
- Long context: neutral surrounding text, testing distant spans.

There are 256 derived variants and 320 total v2 inputs. These are **not**
320 independently authored scenarios. Report the 64 core cases and each
64-case robustness suite separately. Do not combine them into a single
leaderboard score or call the derived variants independent samples.
All variants inherit their source split; do not use holdout variants to tune.
Some transformations are identity operations (for example uppercase on an
already uppercase ledger). Keep those paired controls, but report changed
and unchanged input counts separately. Do not interpret unchanged controls
as evidence of robustness to a transformation.

## Annotation policy

All identities and identifiers are invented. Banking and social-security
numbers are intentionally invalid examples. The NIR category represents
social-security identifiers, not a medical inference. DOB means a person's
date of birth, not ordinary accounting dates. LOC marks a location linked
to private correspondence; ordinary public geographic facts are negative
controls. Full postal addresses remain ADR. REF marks private document
references, not public catalog codes. Numeric amounts and general ledger
accounts are intentionally preserved under this benchmark policy; an actual
client may need a different policy. OCR-like examples are text corruptions,
not evaluations of OCR software.

## Run

From engine/ with PYTHONPATH=src and the locked environment:

```powershell
$env:PYTHONPATH = "src"
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --split dev
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --split holdout
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --suite unicode --split holdout
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --suite uppercase --split holdout
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --suite spacing --split holdout
uv run --locked --offline python -m plivoile_engine.benchmark --corpus v2 --suite long-context --split holdout
```

Future NLP adapters can use select_cases(version, split, suite) and pass
the returned corpus version to benchmark(..., corpus_version=version).
Existing v1 calls continue to work. CI runs core and long-context holdout
baselines; tests validate all suites.

## Remaining work

This is a pilot toward the 1,000-case target, not a complete benchmark or a
representative sample of French documents. The public holdout is not blind.
Further independently written scenarios, independent annotation review,
cross-document grouping and a genuinely private synthetic holdout are needed.
Do not place private holdout data or real client records in the public repo.
The v2 annotation policy is wider than v1; scores across versions are not
directly comparable. This suite does not measure document export leakage,
actual Office/OCR fidelity, restoration, or model redistribution readiness.
