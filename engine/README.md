# Plivoile engine (experimental)

This directory is an independent Python foundation. It is not shipped with
Plivoile 0.1 and does not change the existing desktop, vault or update channel.

## Run the tests

Install Python 3.12 (or 3.13) and uv 0.10.0. From the repository root:

```powershell
cd engine
uv sync --locked --offline
$env:PYTHONPATH = "src"
uv run --locked --offline python -m unittest discover -s tests -v
```

On POSIX systems use `PYTHONPATH=src uv run --locked --offline python -m unittest discover -s tests -v`.
The current project has no third-party runtime or test dependencies. NLP models,
parsers and packaging tools will be evaluated and locked in subsequent PRs.

## Contracts and corpus

`contracts.py` defines detection candidates and a versioned response with UTF-16
code-unit offsets for the current TypeScript UI. Internally, Python uses Unicode
code-point offsets. Always preserve the exact input string. Candidate scores are
not confidentiality guarantees. Overlaps require explicit resolution before
replacement. An empty response never implies that the text is safe to disclose.

The shared synthetic corpus is in `../tests/corpus/fr-detection.json`. Labels
are expected values and categories per example, not occurrence-level ground
truth. The existing TypeScript detector is measured against this small corpus
by `src/engine.baseline.test.ts` (relative to the repository root). It is a
regression check, not a representative accuracy estimate. On the initial 12
examples, replaying the v0.1 rules yields 7 exact category/value matches, 3
misses and 2 false positives (including a SIREN candidate inside a SIRET).
These figures describe raw candidates, not the final exported document.

The DOCX and XLSX fixtures are generated in memory. Their tests currently verify
the fixtures, not a transformation or round trip. Later tests must exercise the
actual parser, exported package, residual identities, formulas and styling.
No real client data may be added to tests or logs.
