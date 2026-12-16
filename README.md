# Plivoile

[![Quality](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml/badge.svg)](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml) · Windows x64 · [MIT](LICENSE) · French-language interface

Prepare a working copy for an AI assistant, review the data that remains visible, and restore the original values locally in the response. Plivoile does not connect to any AI provider.

**Version 0.3.0 pilot for fictional documents.** Detection relies on limited rules. A pseudonymized copy may still reveal an identity or contain confidential information. Do not use it with real client files.

[Download the Windows pilot](https://github.com/arthoriouss/plivoile/releases/latest) · [Security](SECURITY.md) · [Updates](docs/releases.md) · [Contributing](AGENTS.md) · [Roadmap](ROADMAP.md)

![AI copy preview and value review using a fictional example](docs/revision.png)

## First try in five minutes

The application interface is in French; the labels below match the actual controls.

1. Install Plivoile from the releases page. Verify the published SHA-256 hash. The pilot has no Authenticode certificate. Follow your organization's installation policies.
2. Select **Protéger → Essayer un exemple → Analyser**. The original and the AI copy appear side by side. Protected values are highlighted in indigo and displayed with readable labels ("Personne 1", "Société 1"). The exported file contains the `[[…]]` markers.
3. Plivoile flags "Horizon", a proper name that no rule recognizes. Select **Protéger** or **Laisser visible**. Export is blocked until every suggestion has been resolved. An unchecked value remains visible in plain text, highlighted in amber. Select text in the original and press `P`, or use the manual entry field, to protect another exact value.
4. Review the entire copy, including amounts and dates, then select **Exporter la copie**. Plivoile saves the copy under a new name. In the desktop app, the mission and its mappings are kept automatically in **Historique**, encrypted for your Windows session in the app data folder. In a browser, the history lasts only for the session: export the vault from **Coffre** before closing.
5. Simulate an AI response by adding a conclusion to the copy.
6. In **Historique**, select **Restituer** on the mission, then import the response. To restore on another computer, export the vault from the history first: check **Protéger par une phrase secrète** (at least 12 characters) so it opens anywhere; without it, the `.plivoile` file opens only on this computer and Windows session. Open an exported vault from **Restituer**. Review the restored identities and save the result in a confidential location.
7. Close the session using the "…" menu before switching clients. Closing the mission keeps it in the history; delete it there when the engagement ends. The theme and update-check preference are the only settings persisted by the interface.

## Pilot scope

| Feature     | Scope                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inputs      | Pasted text, UTF-8 TXT and simple DOCX files. One file at a time, up to 5 MB and 100,000 characters.                                                                             |
| Detection   | Patterns for email addresses, French phone numbers, French IBANs, French VAT numbers, SIREN, SIRET, certain titles and legal company forms. No exhaustive identifier validation. |
| Session     | Up to 500 distinct values. Exact, case-sensitive matching. Manual corrections and markers can be reused within the session.                                                      |
| Word        | Rebuilt working DOCX with paragraphs, basic bold, italic and underline. Adjacent fragments are preserved. A merged value may inherit the style of the first fragment.            |
| Restoration | Replacement of known markers, reporting of unknown codes and certain alterations. A moved or deleted token may go unnoticed.                                                     |
| Privacy     | No remote application service. Encrypted local storage, read-only originals and native exports without overwriting.                                                              |

**Word limitations.** The preview displays text. Named styles, pagination, dimensions, numbering and custom properties are not reproduced. Many complex structures are rejected, including tables, images and headers. Restoration does not merge changes back into the original template. Keep the original.

PDF, Excel, OCR, advanced French NLP, multi-user management and MCP remain outside this version.

## Keyboard shortcuts

On the review screen, use `J` and `K` to navigate values, `Space` to protect or leave a value visible, `P` after selecting text to protect it, and `Ctrl+Enter` to export. Switch between light and dark themes from the top bar. The "…" menu contains session closure, the experimental encrypted workspace and updates.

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

| Directory   | Purpose                                                                                        | Shipped |
| ----------- | ---------------------------------------------------------------------------------------------- | ------- |
| `src`       | React interface and TypeScript engine: detection, transformation, DOCX and vault               | Yes     |
| `src-tauri` | Native export without overwriting and signed updates                                           | Yes     |
| `tests`     | Playwright web flows with data generated in memory                                             | No      |
| `docs`      | [Updates and signing](docs/releases.md), architecture decisions in `docs/adr`                  | No      |
| `scripts`   | Local preparation tools, without automatic publication                                         | No      |
| `engine`    | Python lab: benchmarks, Word, Excel, PDF, OCR and local models. [Index](engine/docs/README.md) | No      |

Lab components are not bundled. Debug bridges to the Python engine are compiled only outside release mode. An experiment joins the pilot only with residual-content, integrity and round-trip tests.

## Continuous integration

| Workflow                        | Trigger                                 | Purpose                                                      |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------ |
| `ci.yml` · Quality              | PRs and `main`                          | Interface (lint, tests, build, Playwright) and Windows build |
| `engine-ci.yml` · Python engine | PRs and `main`                          | Python engine tests on Linux and Windows                     |
| `experiment-*.yml`              | PRs affecting relevant files, or manual | Lab experiments, usually with reports uploaded as artifacts  |
| `release-check.yml`             | Manual                                  | Public-channel acceptance test on a runner without secrets   |

No workflow holds the signing key or publishes an update. Signing takes place outside CI as described in [docs/releases.md](docs/releases.md).

## Architecture and contributions

The pilot engine is written in TypeScript. Rules and DOCX operations run in the WebView. Tauri and Rust handle native export and updates. No Python environment is required for the distributed pilot. Contribution conventions are defined in [AGENTS.md](AGENTS.md). The Noirdoc and Open201miles repositories informed the preliminary study. None of their modules are bundled in this pilot.

Use English for technical contributions. Keep user-facing application text in French. See the [roadmap](ROADMAP.md) for priorities and deferred optimizations.

Forks must replace the application identifier, public key, update channel and distribution links. Never post client documents in issues.
