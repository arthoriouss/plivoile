# Isolated CPU profiles

Measure each existing detector in a fresh Python process on Windows and
Linux, including real local GLiNER and CamemBERT inference. Provision pinned
model assets before inference and keep offline flags during measurement.
Reports include initialization time, detector time, RSS before/after loading,
and the maximum observed RSS after each document. The latter is a sampled
high-water mark, not a true process peak; allocator and platform differences
limit comparisons. Business recognizers include their required spaCy engine
in the loading cost. No client data is accepted by the CLI.

From engine, with the experimental environment and offline flags set:

```text
python -m plivoile_engine.model_profile --detector gliner --model-directory /path/to/local/model --suite core --output /path/to/report.json
```

This is the measurement-first stage of performance optimization. No ONNX
conversion or quantization is performed yet: compare output equivalence,
coverage, cold start and memory before adopting such changes. Windows
dependency resolution and real inference are pending CI. No change to model
weights, detection policy, desktop behavior or release.
