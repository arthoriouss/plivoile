# Security and privacy

Plivoile 0.3.0 is a pilot for trusted, fictional files only. A copy can still contain identifying details, including names missed by detection, images, dates and unusual combinations of figures. Review the exported file before sharing it. Pseudonymization is reversible and does not authorize disclosure.

## Local data and recovery

- WebView2 and the local analysis engine can hold sensitive text in memory. Closing a project does not securely erase memory, clipboard history, temporary files, backups or the project's encrypted history.
- Desktop history can retain encrypted mappings, copies and restorations. Use separate projects for separate cases. Deleting a project does not remove independent exports.
- Device-bound vaults (`PLIVOILE2`) depend on the original Windows key. Before changing accounts or machines, export a passphrase-protected vault and verify that it opens. The publisher cannot recover lost keys or passphrases.
- Portable vaults (`PLIVOILE1`) use AES-256-GCM with an authenticated header, a 12-byte IV and PBKDF2-HMAC-SHA256 with a random 16-byte salt and 600,000 iterations. Use a unique passphrase and keep it separate.
- Exported working copies and restorations are ordinary files. Keep them and vaults out of synchronized folders and directories accessible to agents. Browser development mode and desktop sessions without an available Windows key do not retain new history across sessions.

## Activity journal on main after 0.3.0

The journal combines encrypted project history with a separate local list of operational events. This list can include project identifiers, counts, timestamps and versions. The CSV export resolves project titles in clear text. Treat it as confidential. History deletion can remove rows, so the journal is unsuitable as a tamper-proof audit trail.

## Sharing and restoration

- The optional [MCP connector](docs/mcp-connector.md) shares text from retained copies of a connected project with a separate client. Checks against known mappings cannot find every omission. The client can forward text to a remote provider. Disconnecting cannot revoke data already read.
- A valid code can be moved or removed. Absence warnings cover the project and may include values unrelated to the response. Verify names, roles, figures and meaning manually.
- Update checks contact GitHub on request or at startup if enabled. They expose ordinary network metadata. Update signatures are separate from Windows Authenticode signing.

## Reporting a vulnerability

Use GitHub private vulnerability reporting if available or contact the maintainer privately before disclosure. Provide only fictional reproduction steps. Never include a business document, filename, vault, key, sensitive log or client screenshot.
