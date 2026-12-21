# Plivoile

[![Quality](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml/badge.svg)](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml) · Windows x64 · [MIT](LICENSE) · French-language interface

Prepare a pseudonymized working copy, review what remains visible and restore known codes in an AI reply on your computer. Each project keeps its own mappings across documents.

**Windows 0.4.10 pilot · fictional data only.** Detection can miss names, identifiers and indirect clues. A reviewed copy can still identify someone. Never use real client files.

[Download latest Windows pilot](https://github.com/arthoriouss/plivoile/releases/latest) · [Security](SECURITY.md) · [Updates](docs/releases.md) · [Contributing](AGENTS.md) · [Roadmap](ROADMAP.md)

![Review of a fictional example](docs/revision.png)

## First try without an AI service

1. Verify the installer against the published SHA-256 hash. The pilot has no Authenticode certificate. Follow your organization's installation policy.
2. On **Accueil**, choose **Essayer un exemple** and **Analyser**. Rules run first. Wait for the deeper local analysis and check its status. A partial or cancelled analysis can miss additional values.
3. Resolve each suggestion with **Protéger** or **Laisser visible**. Select missed text in the original and press `P`. Check the full copy, including dates, amounts and locations that could identify someone together.
4. Choose **Exporter la copie** to review the confidentiality summary. Use **Revenir à la révision** to make changes or **Enregistrer la copie** to save. Inspect the saved file. The original stays unchanged. Keep the vault and any restored output separate from the copy.
5. Simulate a reply by copying the exported text and adding a sentence without changing the bracketed codes. Open **Décoder une réponse d’IA**, select the matching project and supply that reply. Check who each statement refers to before choosing **Enregistrer la restitution**.
6. Use **Fermer le projet** before switching cases. Closing keeps the encrypted history if the Windows key is available. Delete the project from **Projets** when finished and manage files saved outside the app separately.

## What the Windows pilot includes

| Area        | Scope and limitations                                                                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Input       | One file at a time, up to 100,000 characters. Paste text or import UTF-8 TXT (5 MB), DOCX, XLSX or PDF (20 MB each).                                                                                                                                                                 |
| Detection   | French rules plus a local hybrid engine with business rules and GLiNER ONNX FP16 in the packaged release. Review all results. Browser development and builds without the engine have different coverage.                                                                             |
| Word        | Check text, headers and layout in Word. Resolve tracked changes first. Macros, embedded objects and ActiveX controls can block import.                                                                                                                                               |
| Excel       | Review all sheets, including hidden ones. Check formulas and references. A protected value in an unsupported formula position can block export.                                                                                                                                      |
| PDF         | No page limit; the file stays under 20 MB and the copy under 24 MB. Pages without a text layer use local French OCR. Mean confidence below 65% blocks processing. Check every page visually, including images and masks. The copy may use rendered pages with a text layer.          |
| Restoration | Up to 500 distinct values per project. Only known identifiers restore. An absent project value may be unrelated to the reply. A valid code can be misplaced and figures can change.                                                                                                  |
| Storage     | With a Windows key, desktop history is encrypted locally. Without it, projects last only for the session. For another computer, export a vault with a passphrase of at least 12 characters. A device-bound vault requires the original Windows key. Browser history is session-only. |

Office and PDF support is still under evaluation. Successful export does not establish visual fidelity, exhaustive detection or irreversible redaction.

### Optional AI access

Plivoile does not call an AI provider directly. The [local MCP connector](docs/mcp-connector.md) makes the text of **all retained, checked copies in a connected project** available to a local MCP client. New exports can refresh that selection. The client may send text to a remote service. Review its settings and disconnect the project when finished. Disconnecting cannot recall text already read.

## Keyboard shortcuts

Use `J` and `K` to navigate review values, `Space` to toggle protection, `P` to protect selected text and `Ctrl+Enter` to open the copy summary or save a restoration. Escape returns from the summary without saving. Switch themes in the app settings.

## On main since 0.3.0

- The confidentiality summary counts distinct protected values and actual replacements. Visible choices include dictionary exceptions and dismissed suggestions still present in the copy. Date and euro amount counts use limited patterns, can overlap with visible choices and do not establish confidentiality. Confirming a connected project can make the retained copy available to its AI client.
- Before saving a working copy, Plivoile checks the preview and reopens the generated TXT, DOCX, XLSX or PDF. The check looks for selected values, including changes in case, accents, spacing and some regrouped numbers. If blocked, locate the indicated label, protect the other spelling in the original and retry. Office XML checks also cover attributes. PDF readback checks the text layer only. Inspect images and contextual clues manually. This check cannot find every unknown identity and never changes how codes are restored.
- Open **Rechercher** with `Ctrl+K` to navigate or find projects and files by name. **Documents** lists copies and restorations across projects. Check the type before sharing a file. Restorations can contain the original values.
- **Journal** shows local activity. Deleting a project removes its history-derived rows. The CSV includes project titles and must be treated as confidential. **Guides et aide** works offline.
- **Réglages → Détection** applies to new analyses across projects. Disabled categories still require review. **Ne jamais masquer** can suppress suggestions, so review exceptions before switching cases. Existing vault mappings remain protected. If the Windows key is unavailable, an existing sealed dictionary blocks new analyses and settings changes until the key returns. Without a saved dictionary, new terms can be used in memory for the session.

## Development

Windows x64 prerequisites: Node.js 24, npm, rustup, Microsoft C++ tools, Windows SDK and WebView2. The Rust version is pinned in [rust-toolchain.toml](rust-toolchain.toml).

```powershell
npm ci
npx playwright install chromium --only-shell
npm run desktop
```

Use `npm run dev` to inspect the interface in a local browser. Browser downloads replace the native dialog in this mode. Use fictional data.

| Command                                                                                             | Check                                                                |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `npm run check`                                                                                     | ESLint, Vitest, TypeScript, Vite build and Playwright Chromium flows |
| `npx prettier --check .`                                                                            | Interface and documentation formatting                               |
| `cargo test --release --locked --manifest-path src-tauri/Cargo.toml`                                | Native code tests                                                    |
| `cargo clippy --release --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Rust static analysis                                                 |
| `npm run bundle`                                                                                    | Local NSIS package without publication                               |

Playwright tests cover the web interface of the pilot. Windows dialogs, WebView2, Office rendering and migration between versions require separate Windows tests.

## Repository layout

The repository contains the distributed pilot and a research lab. Only the pilot is included in the Windows installation.

| Directory   | Purpose                                                                          | Shipped                      |
| ----------- | -------------------------------------------------------------------------------- | ---------------------------- |
| `src`       | React interface and TypeScript engine: detection, Office and PDF handling, vault | Yes                          |
| `src-tauri` | Native export without overwriting and signed updates                             | Yes                          |
| `tests`     | Playwright web flows with data generated in memory                               | No                           |
| `docs`      | [Updates and signing](docs/releases.md), architecture decisions in `docs/adr`    | No                           |
| `scripts`   | Local preparation tools, without automatic publication                           | No                           |
| `engine`    | [Python lab](engine/docs/README.md) and packaged inference worker                | Worker and dependencies only |

The release installer includes a staged local engine. The research benchmarks and debug-only bridges stay outside the release. A plain development build can run with rules alone.

## Continuous integration

| Workflow                        | Trigger                                 | Purpose                                                      |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------ |
| `ci.yml` · Quality              | PRs and `main`                          | Interface (lint, tests, build, Playwright) and Windows build |
| `engine-ci.yml` · Python engine | PRs and `main`                          | Python engine tests on Linux and Windows                     |
| `experiment-*.yml`              | PRs affecting relevant files, or manual | Lab experiments, usually with reports uploaded as artifacts  |
| `release-check.yml`             | Manual                                  | Public-channel acceptance test on a runner without secrets   |

No workflow holds the signing key or publishes an update. Signing takes place outside CI as described in [docs/releases.md](docs/releases.md).

## Architecture and contributions

The WebView handles review, document transformations and rule-based detection. Rust handles native exports, the local engine host, the optional MCP process and updates. Users do not need to install Python separately. Contribution conventions are defined in [AGENTS.md](AGENTS.md). The Noirdoc and Open201miles repositories informed the preliminary study. None of their modules are bundled in this pilot.

Use English for technical contributions. Keep user-facing application text in French. See the [roadmap](ROADMAP.md) for priorities and deferred optimizations.

Forks must replace the application identifier, public key, update channel and distribution links. Never post client documents in issues.
