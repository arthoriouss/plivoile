# Local GLiNER experiment

The first candidate is [urchade/gliner_multi-v2.1](https://huggingface.co/urchade/gliner_multi-v2.1/tree/443d26d654e0324125a96bebd8e796c14ff2efe6), Apache-2.0, with its published SafeTensors SHA-256 verified before loading. The mDeBERTa backbone configuration and tokenizer come from a fixed revision of the MIT-licensed Microsoft model. The PII-specific checkpoint is deferred because the inspected upstream revision only publishes pickle-format weights. No model is redistributed. Dependency hashes are resolved and recorded per CI run, not yet a portable committed lock.

Provisioning is a separate explicit network step that accepts no documents. Inference requires a fresh process with HF_HUB_OFFLINE=1 and TRANSFORMERS_OFFLINE=1, a locally provisioned checkpoint and CPU. These flags are not an OS-level network sandbox. Keep the model directory outside the repository. Never run on client data. No source text is emitted by the benchmark; exceptions from third-party libraries are only tested on synthetic inputs.

The adapter implements the same Detector contract as the Presidio/spaCy adapter. It preserves Unicode offsets, retains overlaps between categories, deduplicates identical window predictions, and rejects malformed spans. Windows use the model's word splitter (96 words, 24 overlap); truncation warnings fail the run. The window size and labels are initial fixed experimental choices, not validated privacy guarantees. The score is a model score, not a calibrated probability.

The experiment compares rules, Presidio/spaCy and GLiNER individually and all four unions (seven configurations total). GLiNER is composed through Plivoile's detector contract, not registered inside Presidio yet. Report exact metrics and candidate coverage on PPB v1 and v2 core dev/holdout and v2 long-context holdout. The public holdouts must not be used for tuning. Candidate union is not conflict resolution or export authorization.

Linux CPU CI is the initial real-model run; Windows core unit tests use fake models. Runtime and RAM reports are diagnostic shared-process measurements (RSS snapshots, not isolated peak usage). Cached unions have no runtime claim. The other robustness suites can be run with --suite unicode, uppercase or spacing. Real Windows model execution, independently authored blind cases, stronger token-budget verification, isolated memory benchmarking and actual export leakage checks remain outstanding.

## Run locally

From engine, in an isolated Python 3.12 environment, resolve and install experiments/requirements-gliner.in with hashes as in CI. Set PYTHONPATH=src. Run experiments/prepare_gliner.py --directory with a new absolute directory outside the repository. Then in a fresh process set HF_HUB_OFFLINE=1 and TRANSFORMERS_OFFLINE=1 and run:

```text
python -m plivoile_engine.gliner_benchmark --model-directory /path/to/local/model --corpus v2 --split holdout --output /path/to/report.json
```

No desktop, release, sidecar or production workflow changes.
