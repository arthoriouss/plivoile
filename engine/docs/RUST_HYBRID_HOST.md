# Debug persistent Rust hybrid host

A bounded sequential host retains the worker for up to 128 requests.
Configure a trusted absolute Python interpreter, model folder and expected
graph digest with PLIVOILE_DEV_PYTHON, PLIVOILE_DEV_GLINER and
PLIVOILE_DEV_GRAPH_SHA256 before starting the debug application. Set offline
flags, reject malformed responses and invalid UTF-16 boundaries, time out
writes and reads, and discard the worker after a failure. No fallback.
The debug-only command accepts text, not file paths or arbitrary commands.
Use synthetic inputs only. Release invoke handler is unchanged.

Existing Windows CI exercises the rules protocol; an opt-in real-model Rust
test uses the same developer environment variables and PLIVOILE_TEST_HYBRID=1.
Strict duplicate JSON keys, process-tree isolation, cancellation, app-exit
cleanup of static worker state, trusted runtime signing, and OS-level network
isolation are outstanding. No production export approval.
