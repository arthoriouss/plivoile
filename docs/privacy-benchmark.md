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
