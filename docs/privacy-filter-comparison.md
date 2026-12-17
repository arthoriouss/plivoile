# OpenAI Privacy Filter compared with GLiNER

Question: should the local engine adopt
[openai/privacy-filter](https://huggingface.co/openai/privacy-filter/tree/7ffa9a043d54d1be65afb281eddf0ffbe629385b)
(Apache-2.0 open weights) in place of, or next to, the GLiNER model that the
desktop engine runs now (`urchade/gliner_multi-v2.1`, FP16 ONNX graph staged
by the engine installer)?

**Recommendation: do not adopt or integrate it. Keep GLiNER.** On the
synthetic French corpus Privacy Filter finds fewer names, has no
organisation category, tags every date and many ordinary words, and needs
about twice the memory. Added on top of the current hybrid engine it covers
11 more occurrences (+1.1 points) for 32 more false positives.

Nothing here was integrated into the application. The model files stayed in
a folder outside the repository and were never committed.

## Setup

- Corpus: `src/bench/corpus.json`, 496 fictional cases (248 dev, 248
  holdout), 989 gold occurrences, 62 negative cases. No real document was
  used.
- Privacy Filter: revision `7ffa9a04`, `model.safetensors` in BF16, loaded
  with `transformers` 5.22.2 (native `openai_privacy_filter` architecture,
  `trust_remote_code=False`), offline, on CPU with PyTorch 2.15. Spans are
  decoded with a constrained BIOES Viterbi pass using the model's default
  calibration (all biases 0). No fine-tuning, no threshold tuning.
- GLiNER: the FP16 ONNX graph used by the desktop app, the same labels,
  windows and threshold as `OnnxDetector`.
- Both models ran in the application's installed engine runtime (Python
  3.12, ONNX Runtime 1.32) with `HF_HUB_OFFLINE=1`, in one process per run.
- Machine: Intel i9-11900K (16 logical CPUs), 64 GB RAM, Windows 10.

Privacy Filter predicts 8 categories. They were mapped to the closest
Plivoile kind and scored by group:

| Privacy Filter label | Scored as                                        |
| -------------------- | ------------------------------------------------ |
| `private_person`     | PER                                              |
| `private_address`    | ADR (gold ADR and LOC)                           |
| `private_email`      | EMAIL                                            |
| `private_phone`      | TEL                                              |
| `private_date`       | DOB                                              |
| `account_number`     | ID (gold IBAN, SIREN, SIRET, TVA, NIR, REF, EMP) |
| `private_url`        | not scored (no gold kind)                        |
| `secret`             | not scored (no gold kind)                        |

There is no organisation label, so ORG recall is 0 by construction.

## Weights format

Safe to load without executing code:

- The revision publishes `model.safetensors` (2,798,989,498 bytes),
  `original/model.safetensors`, ONNX variants (FP32 with external data,
  FP16, Q4, Q4F16 and an int8 `model_quantized` of about 1.6 GB) and
  `tokenizer.json`. There is no `.bin`, `.pt`, `.pkl` or other pickle file.
- The downloaded weights and tokenizer match the Hub LFS SHA-256 digests;
  the benchmark script pins and re-checks them before loading.
- The SafeTensors header (15,536 bytes) declares 140 tensors (132 BF16,
  8 F32) and `{"format": "pt"}`. Header plus tensor data equals the file
  size exactly: no trailing payload.
- The checkpoint needs no remote code: the architecture ships with
  `transformers` 5.22 and loads with `trust_remote_code=False` and
  `use_safetensors=True`.

The "about 1.6 GB" size often quoted is the int8 ONNX variant. The BF16
SafeTensors checkpoint measured here is 2.8 GB, against 580 MB for the GLiNER
graph.

## Model alone

P is precision (a candidate is correct when it overlaps a gold occurrence of
the same group), R is recall (the gold occurrence is fully covered by a
candidate of the same group), F1 combines both, and Rp is partial recall (any
overlap). All 496 cases:

| Group | GLiNER P | GLiNER R | GLiNER F1 | GLiNER Rp | PF P  | PF R  | PF F1 | PF Rp |
| ----- | -------- | -------- | --------- | --------- | ----- | ----- | ----- | ----- |
| PER   | 0.949    | 0.822    | 0.881     | 0.85      | 0.808 | 0.668 | 0.731 | 0.71  |
| ORG   | 0.844    | 0.904    | 0.873     | 0.97      | —     | 0     | —     | 0     |
| ADR   | 0.814    | 0.181    | 0.296     | 0.96      | 0.495 | 0.241 | 0.324 | 0.48  |
| EMAIL | 1.000    | 0        | 0         | 0.18      | 1.000 | 0.633 | 0.775 | 0.67  |
| TEL   | 0.895    | 0.425    | 0.576     | 0.42      | 0.870 | 0.500 | 0.635 | 0.50  |
| DOB   | 0.684    | 1.000    | 0.813     | 1.00      | 0.353 | 0.923 | 0.511 | 0.92  |
| ID    | 0.667    | 0.117    | 0.199     | 0.12      | 0.791 | 0.149 | 0.250 | 0.15  |

Holdout only (248 cases):

| Group | GLiNER P / R / F1     | Privacy Filter P / R / F1 |
| ----- | --------------------- | ------------------------- |
| PER   | 0.942 / 0.809 / 0.870 | 0.824 / 0.600 / 0.694     |
| ORG   | 0.900 / 0.890 / 0.895 | — / 0 / —                 |
| ADR   | 0.864 / 0.191 / 0.313 | 0.393 / 0.255 / 0.309     |
| EMAIL | 1.000 / 0 / 0         | 1.000 / 0.605 / 0.754     |
| TEL   | 0.909 / 0.455 / 0.606 | 0.833 / 0.455 / 0.588     |
| DOB   | 0.650 / 1.000 / 0.788 | 0.353 / 0.923 / 0.511     |
| ID    | 0.667 / 0.124 / 0.210 | 0.857 / 0.158 / 0.267     |

Recall by gold kind (fully covered by a candidate of the same group):

| Kind  | Gold | GLiNER | Privacy Filter |
| ----- | ---- | ------ | -------------- |
| PER   | 241  | 198    | 161            |
| ORG   | 177  | 160    | 0              |
| REF   | 167  | 22     | 12             |
| EMAIL | 79   | 0      | 50             |
| ADR   | 69   | 1      | 18             |
| EMP   | 45   | 5      | 1              |
| IBAN  | 44   | 10     | 23             |
| TEL   | 40   | 17     | 20             |
| SIREN | 26   | 0      | 4              |
| SIRET | 26   | 2      | 7              |
| DOB   | 26   | 26     | 24             |
| TVA   | 19   | 1      | 3              |
| NIR   | 16   | 0      | 1              |
| LOC   | 14   | 14     | 2              |

Other figures, all cases:

| Measure                                    | GLiNER                | Privacy Filter        |
| ------------------------------------------ | --------------------- | --------------------- |
| Gold covered by any label                  | 49.2%                 | 39.2%                 |
| Gold covered by any label, holdout         | 47.1%                 | 37.8%                 |
| Candidates overlapping no gold occurrence  | 69                    | 76                    |
| Negative cases with at least one candidate | 23 / 62               | 28 / 62               |
| Exact typed span P / R / F1                | 0.575 / 0.421 / 0.486 | 0.505 / 0.264 / 0.347 |

GLiNER's low ADR, EMAIL and ID full-coverage recall is expected: in the
application those kinds come from the rules and business recognizers, and
GLiNER is asked mainly for names, organisations and places.

## Desktop pipeline

Each model's candidates were exported as sidecar responses and merged with
the rules by `src/bench/hybrid.test.ts`, exactly as the application does.
Privacy Filter candidates were given the same model-only policy as GLiNER (a
date with no birth context or a lowercase name stays a hint); URL and secret
candidates were dropped.

| Pipeline                            | Covered | With suggestions | Holdout | False positives | Holdout FP |
| ----------------------------------- | ------- | ---------------- | ------- | --------------- | ---------- |
| Hybrid (current: business + GLiNER) | 91.8%   | 93.3%            | 90.1%   | 16              | 8          |
| Business + Privacy Filter           | 89.6%   | 90.4%            | 87.3%   | 48              | 30         |
| Business + GLiNER + Privacy Filter  | 92.9%   | 94.1%            | 91.5%   | 48              | 30         |
| Rules + GLiNER                      | 90.7%   | 92.3%            | 89.1%   | 16              | —          |
| Rules + Privacy Filter              | 88.9%   | 89.8%            | 86.7%   | 48              | —          |

The current row reproduces the figures in
[DESKTOP_MODEL_COMPARISON.md](../engine/docs/experiments/DESKTOP_MODEL_COMPARISON.md),
which validates the harness. Replacing GLiNER lowers PER coverage from 88.0%
to 82.6%, ORG from 96.0% to 89.3% (left to the business recognizers) and LOC
from 100% with suggestions to 64.3%. Adding Privacy Filter to the current
hybrid raises PER to 89.6%, ORG to 97.2%, TEL to 97.5% and SIRET to 84.6%,
but triples the false positives.

## Latency and memory

Sequential runs over the 496 cases, one process per run, CPU only. Load time
for Privacy Filter includes hashing its 2.8 GB weights.

| Run                        | Load   | RSS after load | Peak working set | Mean / doc | Median | p95     | Mean, 64 docs ≥ 1,000 chars |
| -------------------------- | ------ | -------------- | ---------------- | ---------- | ------ | ------- | --------------------------- |
| GLiNER ONNX, 2 threads     | 26.1 s | 1.49 GB        | 1.65 GB          | 974 ms     | 309 ms | 5403 ms | 5366 ms                     |
| GLiNER ONNX, 8 threads     | 11.1 s | 1.46 GB        | 1.63 GB          | 445 ms     | 118 ms | 2702 ms | 2628 ms                     |
| Privacy Filter, 2 threads  | 11.9 s | 3.16 GB        | 3.62 GB          | 587 ms     | 245 ms | 2784 ms | 2726 ms                     |
| Privacy Filter, 8 threads  | 15.2 s | 3.17 GB        | 3.66 GB          | 376 ms     | 186 ms | 1507 ms | 1515 ms                     |
| Business recognizers alone | 15.4 s | —              | 0.82 GB          | 15 ms      | —      | —       | —                           |

The application now runs GLiNER with three quarters of the logical cores,
between 2 and 8 intra-op threads; the comparison below was measured at 2. Privacy Filter is about
40% faster per document at that setting, mostly on long documents: its
128k-token context reads a whole document in one pass, while GLiNER is run
over overlapping windows. Short documents are faster with GLiNER. Privacy
Filter needs about 2.2 times the memory. GLiNER gives identical candidates
with 2 and 8 threads; Privacy Filter differs in 2 cases.

## Failure patterns

Observed on synthetic text only:

- Every date is tagged `private_date`, including invoice, closing and due
  dates (37 such false positives, for example a fiscal year end).
- General ledger account numbers and catalogue numbers are tagged as
  addresses or account numbers.
- Capitalised common words and roles are tagged as persons (document
  headings, payment terms, job titles).
- Names written in capitals, initials and names in decomposed Unicode (NFD)
  are often missed.
- Role mailboxes (reception, scanning) are not tagged, whatever the domain;
  this matches a policy of skipping non-personal addresses but leaves them
  unmasked for Plivoile. Emails spread over spaces are missed too.

## Limits

- Synthetic corpus written for Plivoile; results may differ on other text.
- BF16 weights on CPU only. FP32 and the ONNX FP16, Q4 and int8 variants
  were not measured.
- Default operating point: no calibration, fine-tuning or French adaptation.
- `account_number` is a generic label, so identifiers are scored as one
  group rather than per kind.
- Timings come from one machine and one sequential run per setting.

## Reproduction

The script is `engine/experiments/privacy_filter_benchmark.py`. It refuses to
run without the offline variables, refuses pickle files and checks digests.
Download the model at the pinned revision into a folder outside the
repository, then, from the repository root, with the engine runtime:

```powershell
$env:HF_HUB_OFFLINE = '1'; $env:TRANSFORMERS_OFFLINE = '1'
python -I engine/experiments/privacy_filter_benchmark.py record --model privacy-filter --model-directory <privacy-filter folder> --threads 2 --output <out>/pf.json
python -I engine/experiments/privacy_filter_benchmark.py record --model gliner --model-directory <gliner folder> --threads 2 --output <out>/gliner.json
python -I engine/experiments/privacy_filter_benchmark.py record --model business --output <out>/business.json
python -I engine/experiments/privacy_filter_benchmark.py score <out>/gliner.json <out>/pf.json
python -I engine/experiments/privacy_filter_benchmark.py export <out>/business.json <out>/pf.json --output <out>/hybrid-pf.json
```

Then measure the desktop merge with
`$env:PLIVOILE_HYBRID = '<out>/hybrid-pf.json'; npx vitest run src/bench/hybrid.test.ts`.
Recordings contain offsets only, no document text; keep them outside the
repository.
