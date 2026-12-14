# ADR 0001: Introduce an independent Python engine

- Status: Proposed
- Scope: Experimental foundations only

## Context

The existing Tauri pilot uses TypeScript rules and reconstructs minimal DOCX
files. We need to evaluate French NER and richer document processing without
breaking the desktop workflow or existing encrypted vaults.

## Decision

Introduce an independent Python 3.12/3.13 engine with a locked uv environment,
versioned detection contracts and synthetic fixtures. Start with standard
library tests. Keep the existing TypeScript engine active until a replacement
has been measured and validated. Preserve the current vault format.

Evaluate Presidio, French spaCy models and GLiNER against a shared corpus before
choosing a default. Evaluate Office extraction and targeted OOXML rewriting
separately. A later PR may introduce a Rust-controlled sidecar using bounded,
validated local IPC; no network service is required. The sidecar will require
explicit process, filesystem and network restrictions: packaging alone is not
a sandbox. Python will not receive vault keys or unrestricted filesystem access.

## Security boundaries

- No original documents, secrets or client fixtures in GitHub or CI.
- Detection is advisory and never authorizes disclosure.
- Keep originals immutable. Reject unsupported structures until explicitly
  handled; verify the exported package, not only its visible text.
- Review all dependency and model redistribution licenses before adoption.
- The future MCP must be optional and restricted to approved, pseudonymized
  outputs. It must not expose originals, vaults or restored content.
- No release, installer or updater changes in this PR.

## Consequences

Python increases packaging and dependency maintenance costs. A benchmark and
contract tests reduce the risk of migrating prematurely. More work is required
for secure IPC, document fidelity, detection quality and Windows deployment.
A three-version restoration prototype will be evaluated separately; it is not
implemented here.
