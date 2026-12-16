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

## Desktop rules benchmark

`src/bench/` measures the TypeScript rules (`detect`, no known values) on every
synthetic benchmark corpus: v1, the v2 pilot with its unicode, uppercase,
spacing and long-context suites, and extensions A to C (496 cases, 989 expected
occurrences). An occurrence counts as covered when replaced spans cover it
entirely; a hint only counts in the separate "suggested" column. Spans that
overlap no expected value are false positives.

Regenerate the exported corpus after a corpus change, then print the tables:

```sh
cd engine
PYTHONPATH=src uv run --locked --offline python -m plivoile_engine.benchmark_export > ../src/bench/corpus.json
cd ..
PLIVOILE_BENCH=1 npx vitest run src/bench --silent=false
```

Rules are written against the dev split only. The holdout split is the figure to
report, and `src/bench/rules.test.ts` holds floors that may only rise. The [French rule comparison](docs/experiments/FRENCH_DESKTOP_RULES.md)
measured 84.7% coverage overall and 77.9% on holdout, up from 81.3% and
75.0%. False positives remained at 16 across 62 negative cases. Before the rule pass of
this benchmark: 22.3% covered. The rules also read text with decomposed accents
(NFD) and keep the form the document holds, and tolerate common OCR noise
after a label (spaced e-mail addresses, O or I read for a digit).

`src/bench/hybrid.test.ts` measures the desktop pipeline (rules merged with the
hybrid engine's candidates) from recorded engine responses. It runs only when
`PLIVOILE_HYBRID` names a local JSON file of responses keyed `corpus|suite|id`;
CI never loads the model for it. Historical result with the `gliner-multi-v21` recording, before the latest rule changes: 91.8%
covered overall, 90.1% on the holdout, 16 false positives (44 before). What the
model alone reports becomes a hint rather than a marker when it is a date with
no birth word before it, or a name with no capital letter; a name made only of
generic contract words ("PRESTATAIRE", "Établissement secondaire") is dropped.
The false positives were reviewed on both splits, so the holdout no longer
gives an independent precision figure. Other models were compared in
[experiments/DESKTOP_MODEL_COMPARISON.md](docs/experiments/DESKTOP_MODEL_COMPARISON.md).
