# Experimental one-shot sidecar protocol

This increment provides a dependency-free Python stdin/stdout entry point
and a test-only Rust subprocess harness. No Tauri command, desktop wiring,
packaging, or model selection is added. Only the existing FrenchRules
detector is used to validate the transport. The host sends one UTF-8 JSON
object to stdin and closes it; the process writes one JSON response then
exits. No document text, file paths or credentials are passed in command
arguments or environment variables.

Request keys are protocol_version (integer 1), operation ("analyze") and
text (string). Unknown and duplicate keys, invalid UTF-8, surrogate code
points, unsupported operations, and oversized payloads are rejected.
Limits: 1 MiB request, 100,000 Unicode code points, 10,000 candidates,
1 MiB response. Successful responses use the existing UTF-16 candidate
contract. Errors return a fixed message and nonzero exit; no source text.
An empty candidate set is never disclosure authorization.

The Rust integration test launches a trusted developer interpreter with
-I, uses a fixed repository entry point, discards stderr, bounds stdout,
and terminates the child on timeout. It validates offsets against Unicode
boundaries and rejects unsupported response categories. This is a
synthetic test harness, not a production sandbox: production needs a
verified bundled interpreter, restricted environment and process tree,
robust cancellation, strict response parsing, authenticated packaging,
resource limits and offline isolation. No arbitrary path or shell is
exposed to the frontend. The application behavior remains unchanged.

No real client data, production integration, new dependency or release.
