# Persistent hybrid worker

Compose FrenchRules, the French business rules and GLiNER ONNX once per
worker. The business rules are plain regexes called directly: the worker loads
neither Presidio nor spaCy, and keeps the `presidio-business-fr` detector
identifier for protocol compatibility. Reuse the bounded sequential IPC contract and return
all candidates with original detector identifiers, including overlaps.
No preferred-only filtering, silent fallback or export approval. Startup
failure is a fixed protocol error and nonzero exit. The trusted developer
launcher supplies an explicit local model directory and expected graph
digest; the test derives this from its own exported graph. This is not
authentication of every graph dependency or model configuration.

Linux real-model subprocess smoke with fixed synthetic inputs; Windows
persistent-model testing, packaging, strict host-side validation, native
stdout isolation, process-tree limits and OS network isolation remain
outstanding. Stderr is discarded by the synthetic host. No Tauri command
or user data. Existing rules-only worker remains available for tests only.
