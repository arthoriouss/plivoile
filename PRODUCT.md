# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Windows x64 desktop pilot built with Tauri 2 and a local React interface in WebView2. The browser development mode has session-only history and lacks native protections.

## Users

French accounting and statutory audit firms are the intended audience. A staff member prepares a working copy, reviews remaining information and restores a reply while keeping projects separate. Use only fictional cases during the pilot.

## Product Purpose

Reduce accidental disclosure and manual re-entry. Success requires measuring missed information after review, time spent reviewing, and correctness of the restored reply. A detection score alone cannot establish that a document is safe to share.

## Positioning

Local processing without a Plivoile account. Users control the encrypted mappings and decide whether to share a reviewed copy. An optional [MCP connection](docs/mcp-connector.md) gives a separate client access to the text of retained project copies. That client can transmit information externally.

The business model remains open. Make no promises about future pricing or licensing.

## Operating Context

1. Open a dedicated project or start from **Accueil**. Import one document at a time.
2. Review suggestions and check what remains visible. Reuse mappings only within the same case.
3. Export and inspect the working copy. Keep the vault separate. Closing a project retains its encrypted desktop history when the device key is available.
4. Use **Décoder une réponse d’IA** with the correct project or vault. Verify identities, amounts and meaning before saving the restored output.

## Capabilities and Constraints

Use the [versioned pilot scope](README.md#what-the-windows-pilot-includes) for formats, limits and detection modes. The [roadmap](ROADMAP.md) tracks pending acceptance checks. Keep release capabilities separate from development-only experiments.

- Originals remain read-only. Native exports create a new file without overwriting an existing one.
- No document content, filenames, mappings or secrets in diagnostics, telemetry or CI reports.
- Review remains necessary even after a complete hybrid analysis. Identify partial analysis clearly.
- Preserve exact restoration. Never infer an identity from a similar code.

## Brand Commitments

Use the name Plivoile and French user-facing text. State limitations plainly. Avoid claims of guaranteed confidentiality, anonymization or visual fidelity.

## Evidence on Hand

Examples are fictional. No customer adoption, time savings or testimonials have been established by the repository. Measure these separately from synthetic detection benchmarks.

## Product Principles

1. Make remaining visible information easy to find.
2. Stop and explain when a transformation cannot be verified.
3. Preserve access to the vault and explain its recovery limits.
4. Keep repeated work fast and keyboard accessible.

## Accessibility & Inclusion

Maintain visible focus, readable contrast in both themes, complete keyboard navigation and status cues that do not depend on color alone.
