# Plivoile roadmap

Last updated: December 21, 2026.

This roadmap describes priorities, not a delivery schedule or a guarantee of results. The goal is to make Plivoile useful for accounting and statutory audit firms before making its engine more sophisticated.

- [PRODUCT.md](PRODUCT.md) defines the product, its users and its limits.
- [DESIGN.md](DESIGN.md) defines the experience and interface conventions.
- [AGENTS.md](AGENTS.md) defines contribution rules and security boundaries.
- The [lab index](engine/docs/README.md) and [Windows distribution guide](docs/releases.md) document experiments and publication.

## Starting point

The [Windows pilot](README.md#what-the-windows-pilot-includes) reviewed here is [0.4.10](https://github.com/arthoriouss/plivoile/releases/tag/v0.4.10). It accepts text, DOCX, XLSX and PDF, including local French OCR on pages without a text layer. The release installer bundles a hybrid engine with French business rules and GLiNER ONNX FP16, without Presidio or spaCy. Updates currently download the full package. The optional [MCP connector](docs/mcp-connector.md) exposes the text of all retained, checked copies in a connected project to a separate client, which may forward it externally.

Availability in the fictional-data pilot does not establish Office fidelity, reliable OCR masking or suitability for client work. The lab also compares CamemBERT, spaCy and PaddleOCR. Their benchmark results do not describe the installed application.

The status of individual pull requests lives on GitHub, not in this file. Branch CI results do not replace integrated main validation or user-machine acceptance testing.

## Decision principles

- Privacy first: local processing, read-only originals, no document data in logs, telemetry, CI or AI tools. Network access is reserved for consented updates.
- Preserve guided review, both themes, keyboard accessibility and the French terminology defined in DESIGN.md.
- Refuse rather than guess when uncertain. Never restore by similarity, hide a failure or present partial detection as exhaustive.
- Keep existing models, formats and architecture while they meet requirements. No new heavyweight dependency without a measured benefit.
- An optimization must improve privacy or real usage, or deliver a measurable gain that justifies its maintenance cost. Otherwise, defer it.
- Use only fictional examples for pilot testing. Never upload real client files to the repository, issues, CI or an AI assistant.

## Prioritized work

Start with P0 to establish reliable measurements and address privacy risks. Begin the first P1 interviews during stabilization and use the findings to order the remaining product work. P2 experiments require evidence of a recurring problem. The phases below define acceptance criteria across these issues.

| Priority | Issue                                                      | Outcome                                                                                                        |
| -------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| P0       | [#132](https://github.com/arthoriouss/plivoile/issues/132) | Isolate Vitest discovery so each benchmark runs once on the intended checkout.                                 |
| P0       | [#133](https://github.com/arthoriouss/plivoile/issues/133) | Direct first-time users to the current Windows release and retain historical comparisons.                      |
| P0       | [#134](https://github.com/arthoriouss/plivoile/issues/134) | Measure missed annotations through review and saved-copy readback, including identities outside the vault.     |
| P0       | [#135](https://github.com/arthoriouss/plivoile/issues/135) | Benchmark the installed hybrid engine offline on clean Windows and a representative 8 GB workstation.          |
| P0       | [#136](https://github.com/arthoriouss/plivoile/issues/136) | Validate edited Office files and PDF exports with positive and refusal cases for each format.                  |
| P0       | [#137](https://github.com/arthoriouss/plivoile/issues/137) | Restrict worker file and network access and verify cleanup after failure or cancellation.                      |
| P1       | [#138](https://github.com/arthoriouss/plivoile/issues/138) | Compare manual and assisted workflows with practitioners using fictional cases.                                |
| P1       | [#139](https://github.com/arthoriouss/plivoile/issues/139) | Let reviewers jump from the existing privacy summary to unresolved items and return without losing decisions.  |
| P1       | [#140](https://github.com/arthoriouss/plivoile/issues/140) | Limit MCP access to explicitly selected copies, expire grants and require consent for later exports.           |
| P1       | [#141](https://github.com/arthoriouss/plivoile/issues/141) | Refine the existing accounting and audit presets using measured misses and review effort.                      |
| P1       | [#142](https://github.com/arthoriouss/plivoile/issues/142) | Flag unfamiliar dates and amounts in replies for human review without changing figures or guessing identities. |
| P1       | [#143](https://github.com/arthoriouss/plivoile/issues/143) | Queue imports within a project while retaining individual review and export decisions.                         |
| P1       | [#144](https://github.com/arthoriouss/plivoile/issues/144) | Verify local Authenticode signing separately from updater signatures before wider distribution.                |
| P2       | [#145](https://github.com/arthoriouss/plivoile/issues/145) | Test whether display-only aliases improve review while preserving exact codes in every stored or shared copy.  |
| P2       | [#146](https://github.com/arthoriouss/plivoile/issues/146) | Compare release batching and smaller signed updates while retaining a full offline installer.                  |

Professional profiles, the privacy summary, export rechecks and project-level MCP access already exist. Preserve those workflows while testing the changes above. Defer new platforms, formats and model families until the pilot identifies a specific unmet need.

## Phase 1 — Stabilization and initial feedback

Current priority.

- [x] Finalize the open stabilization PRs, then verify CI on the integrated main commit.
- [ ] Compare the business recognizer changes with the baseline benchmark, especially French social security numbers (NIR), employee IDs, references and false positives. The [desktop rules comparison](engine/docs/experiments/FRENCH_DESKTOP_RULES.md) found 392/503 holdout occurrences covered, up from 377/503, with 16 false positives overall in both runs. Re-evaluate the merged hybrid pipeline separately.
- [ ] Perform real Microsoft Office acceptance tests using fictional documents: open without repair, edit, save, restore and inspect residual content.
- [x] Prepare a Windows test installer of the existing pilot, separate from the public update channel until acceptance testing is complete.
- [ ] Prepare local Authenticode signing for the installer and binary outside public CI. Keep the documented SHA-256 verification for unsigned pilots. Verify publisher identity before wider distribution.
- [ ] Measure engine memory, initialization and analysis time on a modest Windows workstation (8 GB RAM, Office, mail and accounting software open). If the hybrid engine does not fit, move memory and startup work from Phase 4 into Phase 2 as a blocker.
- [ ] Show the pilot to two or three accountants or statutory auditors using fictional documents. Record what blocks or confuses them, what they would need to trust the copy, and which formats matter first. Use these notes to order Phase 2.
- [ ] Test import, review, export, vault (with and without a passphrase), restoration and session closure, including cancellations and failures. First pass done on a fictional note; repeat with the next test installer.

Exit criteria: integrated checks pass, known limits are documented, no blocking defects remain in the supported workflow, and initial user feedback is recorded without client data. Validation of the distributed pilot is not validation of the experimental models. Publication remains an explicit decision and follows the local signing procedure.

## Phase 2 — Product integration

Next priority, in small, independently testable increments. Prioritize acceptance testing of the packaged runtime and review flow, then Word, Excel and PDF. Adjust this order using Phase 1 feedback.

- [x] Prepare a standalone Windows runtime with provisioned models, verified versions and hashes, documented licenses, and no manual Python installation or downloads during analysis.
- [x] Connect hybrid detection to the user workflow, preserve candidates and their sources, and make overlaps and decisions visible. Never export on the basis of an incomplete analysis presented as successful.
- [ ] Word: support validated structures, preserve OOXML integrity, and test restoration of modified documents. Clearly identify rejected structures.
- [ ] Excel: test inline and shared strings, hidden sheets, formulas, cell edits, the vault and exact restoration. Reject unsupported structures.
- [ ] PDF: validate native text, scans and OCR mask geometry. Clearly distinguish irreversible redaction, visual previews and reversible pseudonymization. Pages without a text layer (scans, text printed as outlines) are now read by local Tesseract OCR (French LSTM model, bundled, no network); a page below 65 % mean confidence stops the export. Remaining: real scans across scanners and hardware, handwriting, tables.
- [ ] Strengthen worker boundaries: file access, network access, descendant termination, resource budgets and generic errors. The current Job Object is not a network or filesystem sandbox.
- [ ] Preserve existing vault compatibility, exports without overwriting and recovery after failure or cancellation.
- [x] Mission history: list past missions, their vaults and generated copies and restorations from the interface, so the user can reopen a vault or find a file without browsing folders. Store only an encrypted local index; never filenames or excerpts in logs. Offer deletion and say plainly that a vault sealed with the Windows key is lost if the Windows account changes. Done as projects: one project per mission, with a name, an ongoing or done status, documents added under the same vault, and each written copy or restitution kept sealed with the project so it can be downloaded again.

Exit criteria: an integrated experimental workflow works on a clean, offline Windows machine, with positive and negative tests per format. Validate scope and limitations before expanding availability beyond the fictional-data pilot.

## Phase 3 — User acceptance testing

Expand from the first two or three interviews toward ten practitioners across accounting, statutory audit, payroll and IT. Alternate equivalent fictional tasks between manual preparation and Plivoile. Time the entire workflow through a checked reply, including corrections and failed attempts.

Track unaided completion, repeat-use interest and willingness to pay separately. Test the hypothesis that median completion time falls by at least 50% without increasing omissions or restoration errors. Report sample sizes and limitations. Keep participant details and source material out of issue reports.

- [ ] Test several Windows x64 configurations, including a representative accounting-firm workstation and a clean machine.
- [ ] Use fictional business documents distinct from cases used for tuning: summary notes, reports, engagement letters, trial balances, payroll and scans.
- [ ] Measure omissions, false positives, manual decisions, residual content, Office fidelity, startup time, analysis time and memory.
- [ ] Verify installation, uninstallation, absence of document transfer, offline operation, session closure, export cancellation and vault reopening.
- [ ] Rank defects by risk and frequency. Treat any observed critical residual, incorrect identity restoration, corrupted accepted file or bypassed blocking check as a release blocker for the affected path.

Exit criteria: reproducible acceptance tests, documented results, and critical defects fixed or affected features disabled. Real client data remains outside the scope of the current pilot and requires an explicit decision after security and privacy validation.

## Phase 4 — Deferred optimizations

This backlog does not block initial acceptance testing. Open PRs based on observed problems rather than adding models for their own sake.

- Analyze false negatives and false positives by category and document type.
- Compare GLiNER, Presidio/spaCy and CamemBERT unions on identical cases; keep CamemBERT as a comparator unless its contribution justifies integration.
- Make targeted improvements to French recognizers, especially payroll, references, identifiers and names. Observed on a fictional note: an isolated company name ("Atlas") is missed and a city may be labelled as a place rather than an address component.
- Reduce memory, startup time and long-document processing cost while preserving candidate parity and coverage, unless the Phase 1 workstation measurement makes this a Phase 2 blocker.
- Compare PaddleOCR Small/Medium across scans and hardware; optimize observed OCR issues only.
- Gradually expand the corpus towards 1,000 separately authored scenarios, without counting variants as independent cases. Review annotations and reserve an independent evaluation set not used for tuning.

Acceptance criteria for an optimization: a before/after comparison on comparable data, no security regression, useful improvement and acceptable complexity. Do not remove sensitive candidates solely to improve F1.

## Technical reference points

### Desktop rules at 0.4.10

On the [synthetic rules benchmark](src/bench/rules.test.ts) at commit `7da7db2`, automatic detection covered 392 of 503 holdout occurrences (77.9%). It covered every annotated occurrence in 141 of 217 positive holdout cases (65.0%). The other 76 cases each had at least one miss. These figures precede hybrid analysis, human review and export.

For each engine mode and format, report complete positive cases alongside occurrence coverage at detection, review and saved-copy inspection. Separate intentional disclosures, undetected values and false positives. Count refusals, cancellations and unsupported inputs separately from successful exports. Record visual inspection separately from text readback.

### Historical lab baseline

Historical research baseline: [FP32 benchmark #53](https://github.com/arthoriouss/plivoile/actions/runs/49403856284), Linux runner, public synthetic corpora. The 192 v2 and A/B/C extension scenarios include development and holdout cases, excluding v1 and variants. Extension C was not included in the #53 baseline benchmark.

| Metric                            | Baseline |  Indicative long-term target |
| --------------------------------- | -------: | ---------------------------: |
| v2 holdout exact recall           |    75.7% |                        ≥ 95% |
| v2 holdout exact F1               |    70.2% |                        ≥ 90% |
| Fully covered v2 occurrences      |    56/70 |       Continuous improvement |
| Maximum sampled RSS               | 2.56 GiB |                      < 2 GiB |
| Engine initialization             |     16 s |                        < 5 s |
| Mean short v2 analysis            |   144 ms |                     < 200 ms |
| Mean long v2 analysis             |   3.84 s | Define after Windows testing |
| Authored v2 + extension scenarios |      192 |              1,000 gradually |

For the separate desktop evaluation, see the [rules and recorded hybrid results](engine/README.md). Recorded responses do not test the installed Windows runtime. Do not compare coverage directly with exact recall.

These are research reference points, not delivery commitments or sufficient privacy criteria. Sampled RSS is not a true peak. Linux timings do not predict Windows timings. Public holdouts are not blind tests. A high score guarantees neither a copy free of sensitive data nor restoration quality. Update the baseline after a validated comparison without erasing its history.

## Phase 5 — Prepare version 1.0

- [ ] Define and document the supported scope, rejected formats, and detection and restoration limits.
- [ ] Validate security boundaries, offline processing, absence of document leakage in logs and vault management; perform an appropriate security review before business use.
- [ ] Validate document fidelity and integrity within the advertised scope.
- [ ] Test the standalone installer, vault migrations and signed updates from an earlier version; document rejection of altered signatures and key recovery.
- [ ] Provide a user guide, a defect-reporting procedure without client data, documentation of limitations and required license notices.

Version 1.0 is a product decision based on these validations, not a PR count or reaching 1,000 scenarios. The business model remains open, as stated in PRODUCT.md. No date or intermediate version is mandated. Public CI must never publish an update.

## Tracking

Update this roadmap when a phase changes, a reference measurement is validated or a scope decision is made. Each PR identifies the problem solved, tests, limitations and practical benefit. Deferred ideas stay in the backlog instead of multiplying active workstreams.
