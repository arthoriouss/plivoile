# Local French NLP experiment

This is an experimental evaluation, not a desktop feature or a release
dependency. The core uv project and its lockfile remain unchanged.

## Dependencies and provenance

- [Presidio Analyzer 2.2.366](https://pypi.org/project/presidio-analyzer/2.2.366/):
  MIT project; inspect the installed distribution and third-party notices
  before redistribution.
- [spaCy 3.8.21](https://pypi.org/project/spacy/3.8.21/): MIT project.
- [fr_core_news_md 3.8.0](https://github.com/explosion/spacy-models/releases/tag/fr_core_news_md-3.8.0):
  upstream model release declares LGPL-LR and provides the SHA-256 used in
  requirements.in. Model and training-resource redistribution obligations
  need separate review before bundling.

The experimental direct dependencies are pinned. CI resolves transitive
dependencies with hashes, installs only binaries, and uploads the resolved
requirements together with the reports. This is a per-run resolution, not yet
a reviewed, committed cross-platform lockfile; future reproducibility needs
that additional step. Do not copy model weights into the repository.

## Run locally

Use a separate checkout or fresh virtual environment. From engine/:

```powershell
python -m pip install uv==0.10.0
uv venv
uv pip compile --generate-hashes --only-binary :all: experiments/requirements.in -o experiments/requirements-resolved.txt
uv pip sync --require-hashes --only-binary :all: experiments/requirements-resolved.txt
uv pip check
$env:PYTHONPATH = "src"
uv run --no-sync --offline python -m unittest discover -s experiments -p "test_*.py" -v
uv run --no-sync --offline python -m plivoile_engine.nlp_benchmark --split holdout
```

On POSIX, use `export PYTHONPATH=src` instead of the PowerShell assignment.
The install/resolve phase needs network access. The detector loads only the
installed model package on CPU and fails on missing or unexpected versions.
It bypasses Presidio's default model auto-download loader. The smoke tests
guard Python socket connections and spaCy downloads; this is not process-level
network isolation or proof against all native dependency behavior.

## Benchmark policy

Run rules, Presidio/spaCy NER and the union of both on identical PPB splits.
The explicit Presidio registry contains only the French spaCy recognizer.
Presidio's default recognizers are not loaded; structured identifiers come
from FrenchRules. Person and organization labels map to PER and ORG. LOCATION
maps to LOC, not ADR: a city mention is not a full postal address. Since PPB v1
has no LOC annotations, such predictions count as false positives under its
exact-label policy; coverage metrics still measure span coverage. MISC is
ignored. The fixed default NER score is not a calibrated probability.

Use development results for design decisions, not the public holdout. The
corpus is small, synthetic and public. The hybrid union can increase recall
while adding false positives and overlapping candidates. No overlap resolver,
export authorization, actual document redaction, RAM measurement, or secure
sidecar is introduced here. Reports contain aggregate metrics only.

Results are pending real-model CI execution. Do not claim a score until the
workflow completes.
