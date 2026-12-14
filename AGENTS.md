# Contribution guide

Plivoile is a Tauri 2 pilot for Windows x64. The user interface and user-facing messages are in French. Preserve keyboard accessibility and both themes.

## Language conventions

- Use English for pull request titles and descriptions, issues, commit messages, branch names, code identifiers, comments, README, ROADMAP and technical documentation.
- Prefer concise Conventional Commits-style titles, such as `fix(engine): preserve OOXML namespaces`.
- Keep application labels, user-facing errors and help text in French. French-language synthetic corpus content and actual UI labels must not be translated for the sake of technical consistency.
- Conversations with French-speaking contributors and user-facing guides may remain in French. Translate existing technical documentation when it is relevant to the work; do not rewrite Git history merely to change language.

## Boundaries

- Documents are read-only. The Rust command creates a new file selected by the user. Do not extend permissions to arbitrary paths.
- Documents, mappings and secrets remain local. No content, filenames or excerpts in the console, CI reports, AI tools, logs or telemetry.
- No real client data in the repository, even anonymized, including screenshots and test datasets. Write fictional examples from scratch and prefer generating documents in memory from code. Never commit a fixture or screenshot derived from a real file.
- Reserve network access for consented updates. Keep signing separate from public CI. Never include secrets in the binary or command arguments.
- Do not restore by similarity. When uncertain, stop the export and explain the limitation. Never claim unproven visual fidelity.

## Entry points

- `src/engine.ts` contains pure detection and transformation logic.
- `src/documents.ts` imports and reconstructs a minimal working document. Every newly supported structure requires residual-content, integrity and round-trip tests.
- `src/vault.ts` versions the vault format. Preserve the ability to read existing backups with every change.
- `src-tauri/src/export.rs` handles native writes. `src/Updater.tsx` must not receive document data.
- The scripts directory never publishes anything automatically.

## Checks

After `npm ci` and installing Chromium, run `npm run format`, `npm run check` and the Cargo commands used by CI. Test a failure case as well as the expected path. Check `git diff --check` and verify that no unexpected files are present. For distribution changes, consult [docs/releases.md](docs/releases.md), test rejection of an altered signature and verify versions in both manifests. Contribution CI must never be able to publish an update.

Follow the priorities and acceptance criteria in [ROADMAP.md](ROADMAP.md).
