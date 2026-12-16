# French entity rules in the desktop app

## Scope and method

Measured on 2026-12-16 against [the merged privacy summary](https://github.com/arthoriouss/plivoile/commit/e8a9cf8). Both runs use the same checked-in synthetic corpus (Git blob `d9cdc14fa6144bb9f56e464296af35c20e6696a4`). Its 496 cases include variants of the same scenarios. Each split has 217 positive and 31 negative cases. Rules were developed using the development split and new fictional tests. The public holdout is a regression check, not a blind sample of real documents.

Run `detect` with an empty project and default settings, then `locate` to count the spans that would actually be replaced. No model, personal dictionary, prior mappings, suggestions or human decisions contribute to automatic coverage.

- **Covered** means the union of replacements contains the entire annotated occurrence. Overly broad replacements can count.
- **Exact** requires a single replacement with the same start and end. **Typed** also requires the annotated category.
- **Complete cases** count positive cases where every annotation was covered. They can still contain unannotated information or indirect identifying clues.
- **False positives** count replacements with no overlap with any annotation. A partial overlap is not counted as a false positive, even when incorrect.

## Before and after

| Metric                                    |        Baseline |         Updated |
| ----------------------------------------- | --------------: | --------------: |
| Development coverage                      | 427/486 (87.9%) | 446/486 (91.8%) |
| Holdout coverage                          | 377/503 (75.0%) | 392/503 (77.9%) |
| Overall coverage                          | 804/989 (81.3%) | 838/989 (84.7%) |
| Exact boundaries                          |         792/989 |         832/989 |
| Exact boundaries and category             |         777/989 |         824/989 |
| Holdout exact boundaries and category     |         368/503 |         387/503 |
| Complete positive cases                   |         299/434 |         329/434 |
| Complete positive cases on holdout        |         129/217 |         141/217 |
| Complete positive cases in the core suite |         149/210 |         160/210 |
| False positives                           |              16 |              16 |
| Negative cases with a replacement         |           16/62 |           16/62 |

A paired comparison found 19 newly covered occurrences in development and 15 on holdout. None of the previously covered annotations lost coverage. No new non-overlapping false positives appeared. Exact transformation and restoration of the synthetic text with at least one replacement returned the original text in every case. This does not test Office or PDF rendering.

| Category                       | Covered before → after | Typed before → after |
| ------------------------------ | ---------------------: | -------------------: |
| People                         |        144 → 156 / 241 |      138 → 155 / 241 |
| Organizations                  |        149 → 160 / 177 |      143 → 155 / 177 |
| Addresses                      |           46 → 53 / 69 |         46 → 53 / 69 |
| Employee IDs                   |           43 → 45 / 45 |         28 → 37 / 45 |
| References                     |        163 → 165 / 167 |      163 → 165 / 167 |
| French social security numbers |           16 → 16 / 16 |         16 → 16 / 16 |
| Locations                      |             0 → 0 / 14 |           0 → 0 / 14 |

The updated rules use labels, titles and address structure. They keep original characters, including decomposed accents and non-breaking spaces. Company and person names separated by a conjunction can receive separate markers. An identifier pattern does not validate an identifier. Eight employee IDs still have the wrong category. Location cues in new unit tests do not improve the 14 location annotations in this corpus. Review remains necessary.

## Runtime and reproduction

Local Windows measurement with Node 24.14.1, both engine versions transpiled to ESNext using the same TypeScript compiler. Median of nine alternating runs after three warm-ups, excluding loading and measurement of coverage. Calling `detect` across the full corpus took 31.8 ms before and 44.3 ms after. A separate 97,960-character repeated neutral sentence took 4.2 ms before and 6.2 ms after. These are indicative local timings, not WebView2 or model benchmarks.

Run in a clean checkout after `npm ci`:

```powershell
$env:PLIVOILE_BENCH = "1"
npx vitest run src/bench/rules.test.ts --silent=false
```

For baseline counts, use the same measurement code with the engine from `e8a9cf8` in a disposable checkout. Run only the reporting test with `-t "prints aggregate coverage"` because the updated regression floors intentionally exceed the baseline. Do not mix the historical recorded hybrid results with these rule-only measurements.
