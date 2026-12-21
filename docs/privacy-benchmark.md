# Privacy checks through serialized readback

Run `$env:PLIVOILE_BENCH='1'; npx vitest run src/bench/privacy.test.ts --silent=false` in PowerShell from a clean checkout. Only aggregate counts are printed. The eight fictional cases are a separate evaluation set, outside the detector tuning corpus. TXT and generated DOCX are paired representations of the same cases. Do not pool them as independent observations.

The rules run without the answer key. A scripted reviewer keeps automatic decisions except for explicit overrides, adds one missed value, leaves one detected value visible and masks one harmless term. Any advisory recheck findings are left visible. A simulated cancellation stops before serialization. A deliberately altered copy must fail production readback. The other copies pass through serialization, `verifyCopy` and `recheck` in memory.

All annotated occurrences are treated as critical here. Each occurs once. A positive case is complete only when none remains, including deliberately visible values. A partially covered annotation fails the test. A false positive is a replacement disjoint from all annotations. Decision counts include scripted additions, exceptions and recheck advisories, excluding automatic replacements. Count each stage separately. Both negative controls reach readback in each format. One is unmodified and one is intentionally over-masked.

| Mode and format | Stage     | Cases | Complete / positive | Missed / annotated | Deliberately visible | False positives | Decisions |
| --------------- | --------- | ----: | ------------------: | -----------------: | -------------------: | --------------: | --------: |
| Rules, TXT      | Detection |     8 |                 4/6 |                2/7 |                    0 |               0 |         0 |
| Rules, TXT      | Review    |     8 |                 4/6 |                1/7 |                    1 |               1 |         3 |
| Rules, TXT      | Readback  |     6 |                 2/4 |                1/5 |                    1 |               1 |         3 |
| Rules, DOCX     | Detection |     8 |                 4/6 |                2/7 |                    0 |               0 |         0 |
| Rules, DOCX     | Review    |     8 |                 4/6 |                1/7 |                    1 |               1 |         3 |
| Rules, DOCX     | Readback  |     6 |                 2/4 |                1/5 |                    1 |               1 |         3 |

Per format, one blocked and one cancelled case are excluded from readback. One successful copy still contains an identity never added to the vault, even though its email was protected. The intentional disclosure is counted separately.

These are controls for the measurement protocol. They cannot estimate population accuracy or human performance. No disk save, visual inspection, image analysis, Office editing, XLSX, PDF or hybrid inference is exercised here. Track application acceptance separately in [#136](https://github.com/arthoriouss/plivoile/issues/136).

## Full rules holdout through serialized readback, December 21, 2026

Run `$env:PLIVOILE_BENCH='1'; npx vitest run src/bench/holdoutReadback.test.ts --reporter=verbose` in PowerShell. The evaluation uses 248 fictional cases, including 217 positive cases and 31 negatives. It retains variants. Counts describe occurrences, not independent clients.

| Category     | Incomplete after rules | Fully covered by adding suggestions |
| ------------ | ---------------------: | ----------------------------------: |
| Person       |                     66 |                                  17 |
| Organization |                     11 |                                   1 |
| Email        |                      9 |                                   0 |
| Address      |                      9 |                                   0 |
| Location     |                      8 |                                   3 |
| SIRET        |                      6 |                                   0 |
| Phone        |                      2 |                                   0 |
| Total        |                    111 |                                  21 |

| Stage                                       | Completely covered occurrences | No overlap | Partial only | Complete positive cases | Non-overlapping false positives |
| ------------------------------------------- | -----------------------------: | ---------: | -----------: | ----------------------: | ------------------------------: |
| Automatic rules                             |                        392/503 |         83 |           28 |                 141/217 |                               8 |
| Accept all 61 distinct per-case suggestions |                        413/503 |         37 |           53 |                 159/217 |                              10 |
| TXT readback                                |                        413/503 |         37 |           53 |                 159/217 |                              10 |
| Minimal DOCX readback                       |                        413/503 |         37 |           53 |                 159/217 |                              10 |

The simulated reviewer accepts each suggested value once per case. The scorer uses gold offsets only after decisions. An occurrence counts as covered only if the union of actual replacement spans leaves no gap. A partly masked name is still a miss. A serialized copy must pass the production readback, equal the preview exactly and pass the independent recheck before its original span accounting is reused. Both formats yielded 248 readbacks, zero refusals and zero blocking findings per format. The formats repeat the same cases and must not be added together.

**Release implication.** The rules-only simulation left 90 incomplete occurrences in 58 positive cases per format despite successful readback. Prioritize personal names, including partial spans, before broadening trials. Review manually even when the recheck is quiet. These results exclude hybrid inference, human corrections, the complete UI, existing Office packages, rendered images and real client work. They do not measure installed hybrid export quality.

### Live hybrid readback

With the updated [installed runner](installed-benchmark.md) from #180 and this suite in the same checkout, the wrapper runs a second comparison against its temporary local response metadata before cleanup. Without that runner, the hybrid test is skipped unless `PLIVOILE_BENCH_OUTPUT` points to the matching worker run. The test checks the corpus digest and reply count. It uses the same overlap and readback scoring for both modes.

One Windows development run on 64 GB RAM used the installed 0.4.10 engine with the rules and candidate merge at `4a55a80`. The engine manifest matched the digest in the local executable. Independent release attestation and network isolation were not established.

| Stage                                       | Completely covered occurrences | No overlap | Partial only | Complete positive cases | Non-overlapping false positives |
| ------------------------------------------- | -----------------------------: | ---------: | -----------: | ----------------------: | ------------------------------: |
| Automatic hybrid                            |                        454/503 |         29 |           20 |                 181/217 |                               8 |
| Accept all 87 distinct per-case suggestions |                        462/503 |         18 |           23 |                 184/217 |                              23 |
| TXT readback                                |                        462/503 |         18 |           23 |                 184/217 |                              23 |
| Minimal DOCX readback                       |                        462/503 |         18 |           23 |                 184/217 |                              23 |

Of the 49 initial misses, eight locations became fully covered. The remaining 41 incomplete annotations comprise 17 people, nine emails, eight addresses, five SIRETs and two phone numbers. No copy was refused or blocked in either format. Accepting every suggestion added 15 non-overlapping false positives and brought only three additional positive cases to full coverage. This is a stress test of the review policy, not a recommendation to accept every suggestion.

**Decision:** keep trials fictional. Prioritize personal names and contact details, then measure again with a separate evaluation set. No test here establishes that a complete visual document is safe to share.
