# Long document benchmark

## Purpose

Detection rules are frozen while this benchmark sets the next priorities. The four documents in `src/bench/longDocuments.ts` were committed before the first measurement. Never tune a rule on them. Write new documents to validate a fix.

| Document        | Content                                            | Pages | Annotations |
| --------------- | -------------------------------------------------- | ----: | ----------: |
| annual-accounts | Annual accounts, notes, fee details                |    29 |         385 |
| auditor-report  | Audit opinion, agreements, letters, confirmations  |    33 |       1,173 |
| share-transfer  | Share transfer deed, staff list, current contracts |    36 |         877 |
| ledgers         | General ledger and third-party directory           |    40 |         684 |

## Results, December 21, 2026

Measured on `2ba2ddc` with the locally staged engine. An occurrence is covered when every character is masked. A false positive overlaps no annotation.

| Document        | Rules covered | Hybrid covered | Rules false positives | Hybrid false positives |
| --------------- | ------------: | -------------: | --------------------: | ---------------------: |
| annual-accounts |       219/385 |        382/385 |                     1 |                      2 |
| auditor-report  |     529/1,173 |    1,014/1,173 |                     0 |                     14 |
| share-transfer  |       471/877 |        732/877 |                     0 |                    183 |
| ledgers         |       172/684 |        482/684 |                     0 |                    532 |
| Total           |   1,391/3,119 |    2,610/3,119 |                     1 |                    731 |

The hybrid covers 83.7% of occurrences. No document is complete. IBAN, NIR, SIREN, SIRET, VAT, phone, e-mail and employee ID values were all covered. People reach 656/887, organizations 937/1,011 and dates of birth 2/134.

The rules added in #189 and #190 change none of these totals.

## Causes

Of the 509 occurrences the hybrid leaves at least partly visible, 456 sit in tables.

1. **Dates of birth in a column (132).** The label is in the column header, out of reach of the current context checks.
2. **People in table cells (228).** Of these, 166 are partly masked and 62 fully visible. The model often returns one span across two cells. In the auditor file, 224 of 916 entries contain a tab. Overlapping candidates are then dropped (53 there, 108 in the ledgers).
3. **Organizations in the ledgers (74).** 41 are in the repeated page header.
4. **"Cedex 1" after a town (46).** The street, postal code and town are masked.
5. **False positives.** Journal codes and bank labels in the ledgers (`ACH`, `PRLV URSSAF`), jobs and contract roles in the deed (`Menuisier`, `la Partie défaillante`).

## Recommended next step

Treat table structure once rather than adding value patterns: never let a candidate cross a cell, and read the column header as the label of its cells. Measure this on new documents, then rerun this set only as a check.

## Limits

- The author of the documents knew the detector. They are not blind samples.
- Tables are generated from short lists of names and companies, so one cause repeats many times. The percentages describe this set, not real files.
- The text is measured directly, with tabs between cells. PDF and Office extraction, the review screen and the exported copies are outside this benchmark.
- The model took 322 s for the 138 pages on the development workstation, outside the application.

## Reproduction

`$env:PLIVOILE_BENCH='1'; npx vitest run src/bench/longDocuments.test.ts --silent=false` prints the rules report. The hybrid report also needs `PLIVOILE_LONG_HYBRID`, a local JSON file that maps each document id to the engine responses for the pieces returned by `pieces()`. `PLIVOILE_BENCH_VALUES=1` lists the synthetic values missed or wrongly masked.
