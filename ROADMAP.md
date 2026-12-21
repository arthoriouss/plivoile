# Plivoile roadmap

Last updated: December 21, 2026.

The next milestone is a fast, reliable local pseudonymization workflow on Windows. First verify what remains in the exported copy and what comes back after restoration. Then let several collaborators try the validated paths on fictional cases and use their feedback to decide what to build next.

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

## Phase 1 — Pseudonymization first

### Current work, in priority order

| Priority | Work                                                                                     | Evidence required before collaborator trials                                                                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Prevent missed sensitive values                                                          | Extend the [saved-copy checks](https://github.com/arthoriouss/plivoile/issues/134) to identifiers, email variants, payroll, names, references and values absent from the vault. Compare annotated occurrences at detection, review and exported-file readback. Add a regression test for each confirmed leak. |
| P0       | Restore the correct identity                                                             | Check identical names in separate projects, repeated mentions, accents, punctuation, split runs and edited copies. Reopen current and older vaults. Require exact recovery of protected values and preservation of unrelated edits. Refuse ambiguous, altered or unknown identifiers.                         |
| P0       | Inspect hidden Office content [#136](https://github.com/arthoriouss/plivoile/issues/136) | Inspect reconstructed packages for metadata, comments, tracked changes, hidden sheets, shared strings and embedded content. For each structure, verify safe output or explicit refusal. Open accepted files in Word and Excel without repair, edit, save and restore.                                         |
| P0       | Verify PDF and OCR masks [#136](https://github.com/arthoriouss/plivoile/issues/136)      | Compare extracted text and rendered pixels on native, scanned, mixed and rotated pages. Check alignment and unreadable regions. Exercise low-confidence refusal and verify recovery only where the format supports it.                                                                                        |
| P0       | Isolate local processing [#137](https://github.com/arthoriouss/plivoile/issues/137)      | Test denied network and unrelated file access, descendant termination and temporary-file cleanup after success, error, cancellation and forced exit. Inspect logs for leaks using fictional markers.                                                                                                          |
| P1       | Reduce unnecessary review [#141](https://github.com/arthoriouss/plivoile/issues/141)     | Count false positives, suggestions and manual decisions by category and profile. Retest isolated company names and cities within addresses. Compare initials, shortened names and spelling variants with conflicting identities. Ask for review when uncertain. Never infer identity for restoration.         |
| P1       | Keep the interface responsive [#135](https://github.com/arthoriouss/plivoile/issues/135) | Measure the installed hybrid engine offline on clean Windows x64 and a busy 8 GB workstation. Profile startup, memory and long documents. Confirm that cancellation and keyboard review work in both themes.                                                                                                  |

### How to decide whether to start trials

- [ ] Use freshly authored fictional cases separate from tuning. Keep the [desktop rules baseline](#desktop-rules-at-0410) and rerun the same corpus for comparisons. The [desktop rules comparison](engine/docs/experiments/FRENCH_DESKTOP_RULES.md) moved from 377 to 392 of 503 holdout occurrences with 16 false positives overall in both runs. Report automatic misses separately from residuals after review. Investigate coverage or false-positive regressions before accepting an optimization.
- [ ] For each supported format, test a successful round trip and a failure path through the installed app. Include save cancellation, refusal to overwrite, vaults with and without a passphrase, reopening and session closure. Preserve read-only originals.
- [ ] Require zero observed critical residuals in accepted copies, incorrect restorations, corrupted accepted files, bypassed refusals or unauthorized transfers in the evaluated paths. Fix the issue or exclude the affected path from trials. Record sample sizes and untested cases. A clean run cannot establish universal detection.
- [ ] Record build, engine, hardware, workload and run counts. Separate cold startup from warm analysis. Report median and p95 import, analysis and export times, peak memory and cancellation latency. Compare the same workloads before and after each change. Treat crashes, unresponsive review and resource exhaustion as blockers. Set workstation timing budgets from the first measured baseline.
- [ ] Verify integrated CI and document remaining limitations. Share only aggregate findings. Never include document content, filenames, mappings, secrets or participant identities in diagnostics.

### Existing work and deferred decisions

The [test setup](https://github.com/arthoriouss/plivoile/issues/132), [release guidance](https://github.com/arthoriouss/plivoile/issues/133), [review navigation](https://github.com/arthoriouss/plivoile/issues/139) and [explicit MCP selection](https://github.com/arthoriouss/plivoile/issues/140) are in place on main. Keep the connector disconnected during local trials. Automated checks and test tooling still require separate Windows and Office acceptance evidence.

- Keep reply value comparison ([#142](https://github.com/arthoriouss/plivoile/issues/142)) and queued imports ([#143](https://github.com/arthoriouss/plivoile/issues/143)) in draft. Reconsider them after collaborator feedback.
- Defer Authenticode ([#144](https://github.com/arthoriouss/plivoile/issues/144)) until wider Windows distribution is being considered. Keep SHA-256 verification for unsigned pilots, existing updater signature checks and private signing outside public CI.
- Revisit display aliases ([#145](https://github.com/arthoriouss/plivoile/issues/145)), smaller updates ([#146](https://github.com/arthoriouss/plivoile/issues/146)), new formats and new models only when observed problems justify them.

## Phase 2 — Validate the integrated pilot

Use this checklist to verify the Phase 1 criteria on the packaged application before inviting collaborators. Test the existing supported scope first.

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

Start [#138](https://github.com/arthoriouss/plivoile/issues/138) with two or three collaborators once the checks above pass for the selected paths. Observe unaided import, review, export, reopening and restoration. Ask which warnings they understood, what slowed them down and why they would trust or reject the saved copy. Review the findings together before expanding toward ten practitioners across accounting, statutory audit, payroll and IT. Alternate equivalent fictional tasks between manual preparation and Plivoile. Time the entire workflow through a checked reply, including corrections and failed attempts.

Track unaided completion, repeat-use interest and willingness to pay separately. Test the hypothesis that median completion time falls by at least 50% without increasing omissions or restoration errors. Report sample sizes and limitations. Keep participant details and source material out of issue reports.

- [ ] Test several Windows x64 configurations, including a representative accounting-firm workstation and a clean machine.
- [ ] Use fictional business documents distinct from cases used for tuning: summary notes, reports, engagement letters, trial balances, payroll and scans.
- [ ] Measure omissions, false positives, manual decisions, residual content, Office fidelity, startup time, analysis time and memory.
- [ ] Verify installation, uninstallation, absence of document transfer, offline operation, session closure, export cancellation and vault reopening.
- [ ] Rank defects by risk and frequency. Treat any observed critical residual, incorrect identity restoration, corrupted accepted file or bypassed blocking check as a release blocker for the affected path.

Exit criteria: reproducible acceptance tests, documented results, and critical defects fixed or affected features disabled. Real client data remains outside the scope of the current pilot and requires an explicit decision after security and privacy validation.

## Phase 4 — Deferred optimizations

This backlog does not block initial acceptance testing. Open PRs based on observed problems rather than adding models for their own sake.

- Compare GLiNER, Presidio/spaCy and CamemBERT unions on identical cases; keep CamemBERT as a comparator unless its contribution justifies integration.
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
- [ ] Revisit Authenticode before wider distribution and verify publisher identity on the installer and binary separately from the updater.
- [ ] Test the standalone installer, vault migrations and signed updates from an earlier version; document rejection of altered signatures and key recovery.
- [ ] Provide a user guide, a defect-reporting procedure without client data, documentation of limitations and required license notices.

Version 1.0 is a product decision based on these validations, not a PR count or reaching 1,000 scenarios. The business model remains open, as stated in PRODUCT.md. No date or intermediate version is mandated. Public CI must never publish an update.

## Tracking

Update this roadmap when a phase changes, a reference measurement is validated or a scope decision is made. Each PR identifies the problem solved, tests, limitations and practical benefit. Deferred ideas stay in the backlog instead of multiplying active workstreams.
