# Persistent local worker pilot

An experimental newline-delimited JSON worker reuses one detector across
up to 128 sequential requests, with existing size/offset validation.
No request IDs or concurrent in-flight requests; the host must wait for
each response and recycle the worker after the budget. Any malformed
frame produces a fixed error and terminates the worker. Source text stays
in stdin and is never echoed. The original one-shot entry remains intact.

The Rust test uses a trusted development interpreter, fixed entry point,
bounded response frames and response timeout, with child cleanup. It is
exercised by the existing desktop CI environment flag. The worker currently
reuses FrenchRules only; loading production models, a verified packaged
interpreter, full host response validation, cancellation/process-tree
limits, bounded asynchronous writes, sandboxing and Tauri command
integration are outstanding. No frontend or production path is added.
Synthetic tests only; no client documents or release.
