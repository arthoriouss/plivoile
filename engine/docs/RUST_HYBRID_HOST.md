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
- `warm_local_engine` starts the worker and runs one fixed synthetic sentence
  when the app launches, so the model load (about 30 s on the CI runner)
  happens before the first import. The home screen says when the engine is
  loading or could not start.
- `cancel_local_analysis` stops the analyses already requested: the waiting
  thread gives up within 100 ms and drops the worker, which kills it. The
  review keeps the rules, asks for a confirmed full reading as for a failure,
  and the interface warms a new worker.

## Lifecycle

The worker lives in one shared slot used by the warm-up and the analyses, one
request at a time. When the app exits, `RunEvent::Exit` kills it and refuses
new ones; a static would otherwise never be dropped, and the worker's own job
object only closes with the worker. Waits check for a cancellation or an exit
every 100 ms; verifying the engine folder starts no process and is not
interrupted.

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

## Test installer

`src-tauri/tauri.engine.json` adds the staged `engine-stage/` folder to the
NSIS bundle as `engine/`. Its pre-install hook removes the previous
`engine/` folder, so an update never leaves a stale file that would fail the
manifest check. On a reviewed checkout, build an unsigned test installer:

```powershell
.\scripts\build-engine-installer.ps1
```

The script resolves hash-pinned dependencies, downloads the GLiNER weights,
exports the ONNX graph, converts it to FP16 and stages the engine. The FP16
graph is half the size of FP32 with the same candidates on the PPB holdouts,
except for one reviewed span boundary (see
[ONNX_VARIANTS.md](experiments/ONNX_VARIANTS.md)). It then runs the release engine
path on the staged folder (`staged_release_engine`, which also re-verifies
the folder after analysis) and builds the installer with the manifest digest
embedded. It publishes nothing.

The `Expérience · Windows installer with local engine` workflow does the same
on a Windows runner, installs the result silently, runs the engine from the
installed folder and reports installer size, installed size, install time,
verification time and first and warm analysis times. It uploads only the
manifest and the resolved requirements, never the installer, runtime or
weights.

## Outstanding

Authenticode signing of the test installer, a clean-machine install,
dependency licenses, strict duplicate JSON keys and OS-level network
isolation.

## Windows worker limits and remaining trust boundary

The release host checks the installed manifest before starting the isolated interpreter. During startup the trusted Python loader needs the interpreter, packaged libraries, source tree, model graph and tokenizer assets. The entry point rejects audited Python socket and process-launch operations before model loading. Once initialized it rejects audited file opens, directory enumeration and common filesystem mutations before the first request. Existing pipe handles carry the bounded protocol. Failures must return the generic error and retire the worker.

The job limits the process tree to two active processes and 3 GiB of committed memory. The 120-second request timeout, 128-request recycling, cancellation and kill-on-close protections still apply. The memory cap is a provisional safety ceiling, not a measured low-memory guarantee.

Python audit events cover cooperative Python code. Native extensions, unaudited operations, inherited handles and the trusted startup loader remain outside this control. The job does not enforce network or file isolation. Keep deployment limited to fictional data until a separate OS-enforced boundary has been verified, including on an 8 GB workstation.

Run the engine unit suite with PYTHONPATH set to src. The guard test runs in a disposable process and exercises a normal detector, refused file and directory operations, socket creation and child launch. A local Windows smoke run with the packaged 0.4.10 interpreter and graph completed two synthetic requests against the modified entry point. This does not replace testing a newly staged installer.
