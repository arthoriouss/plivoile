# Rust hybrid host

A bounded sequential host keeps one worker for up to 128 requests, times out
writes and reads after 120 s, rejects malformed responses and invalid UTF-16
boundaries, and discards the worker after any failure. The commands accept
text only, never file paths or arbitrary commands. Use synthetic inputs only.

## Commands

- `local_engine_expected` tells the review whether this build ships a local
  engine. When it does not, the review keeps the rules only, as before.
- `analyze_local` analyzes one text. When an engine is expected, any failure
  is reported to the user as a partial analysis. There is no silent fallback.

## Release layout

A release build starts only the engine installed in its resource folder:

```
engine/
  engine-manifest.json
  hybrid_worker_entry.py
  src/
  runtime/python.exe
  models/gliner/model.onnx
```

This is the folder produced by `engine/experiments/stage_windows_engine.py`.
The script prints the SHA256 of `engine-manifest.json`. Build the release
with that value in `PLIVOILE_ENGINE_MANIFEST_SHA256`. The build refuses a
malformed value, and a build without it ships no engine.

Before each worker start, the host checks the manifest against the embedded
digest, then checks every file it lists: no missing, extra or modified file
and no link or reparse point. The graph digest passed to the worker comes from
the verified manifest. Once the executable is signed, it anchors the whole
engine folder. The check happens before start, not while the worker runs.

## Development

A debug build reads the developer's environment instead:

- `PLIVOILE_DEV_ENGINE`: a staged engine folder, verified like a release.
  `PLIVOILE_DEV_ENGINE_MANIFEST_SHA256` optionally anchors its manifest.
- Or `PLIVOILE_DEV_PYTHON`, `PLIVOILE_DEV_GLINER` and
  `PLIVOILE_DEV_GRAPH_SHA256`: a trusted absolute interpreter, a model
  folder and its expected graph digest, with the repository entry point.

With none of these set, a debug build behaves as a build without an engine.
The worker environment is cleared except for system paths, with offline
flags set. Windows starts it without a console window.

Existing Windows CI exercises the rules protocol. An opt-in real-model Rust
test uses the same developer variables and `PLIVOILE_TEST_HYBRID=1`.

## Outstanding

Bundling the engine in the installer, checking that the worker writes nothing
inside the engine folder (that would fail the next start), strict duplicate
JSON keys, cancellation, app-exit cleanup of the static worker, trusted
runtime signing and OS-level network isolation.
