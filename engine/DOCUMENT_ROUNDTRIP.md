# Document roundtrip benchmark pilot

Six minimal synthetic OOXML fixtures test existing DOCX and XLSX operations.
Measure exact rules/business candidate recall separately from explicitly
gold-assisted edit plans. The latter exercise byte-exact restoration of
unchanged copies, exact-token restoration after simulated Word edits and
formula preservation in Excel. An intentionally residual source value in
Excel metadata is a negative control; the benchmark must report it.

Run from engine with PYTHONPATH=src:

```text
python -m plivoile_engine.document_roundtrip
```

The standard Python CI tests the aggregate report on Windows and Linux.
This is not a full workflow with real Claude, encrypted persistence,
neural models, a UI or Office rendering. Fixtures are minimal synthetic
packages, not independent representative files. Known-value residual
checks are fixture-specific and incomplete. No export authorization,
client documents or release.
