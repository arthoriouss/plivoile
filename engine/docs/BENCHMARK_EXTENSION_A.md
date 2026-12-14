# PPB v2 extension A

This increment contains 48 separately specified synthetic scenarios (24 dev,
24 public holdout), across eight existing domains. It complements rather than
replaces v1 and v2-pilot. Cases cover correspondence, ledger rows, control
notes, contracts, payroll, banking, OCR-like corruption and negative controls.
All identities are fictional and the contact and financial identifiers are
test strings. Some scenarios share fictional identities within their split;
they are not statistically independent samples. This is a separate public
extension, not a blind test. It was written after the previous results were
known and requires independent annotation review.

Run from engine with PYTHONPATH=src:

```text
python -m plivoile_engine.benchmark_extended --split holdout
```

The previous 64 core v2 cases and these 48 give 112 authored v2 scenarios;
the previous 256 derived robustness variants are counted separately.
The 1,000-case target remains outstanding. Do not tune on public holdout.
Model adapters can import corpus() and call benchmark with the explicit
corpus version. Unified multi-model CLI integration is a later change
to avoid concurrent edits to the benchmark entry point.
