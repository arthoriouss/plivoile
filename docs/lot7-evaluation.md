# Batch 7 evaluation

Compare main at 5b5a783 with the combined changes for #182–#187.
All inputs are fictional. The historical evaluation informed development.
The new evaluation was written separately without access to the prior corpus
or detector implementation. Its cases were fixed before measurement. The test
uses Unicode code point offsets and the same coverage logic as the older suite.

| Rules only           | Covered occurrences | Complete positive cases | Disjoint false positives |
| -------------------- | ------------------: | ----------------------: | -----------------------: |
| Historical baseline  |             392/503 |                 141/217 |                        8 |
| Historical combined  |             435/503 |                 163/217 |                        8 |
| Independent baseline |               49/54 |                   15/20 |                        1 |
| Independent combined |               49/54 |                   15/20 |                        1 |

The historical rules reduced partially covered occurrences from 28 to 2.
On the independent set, 48 matches had both exact boundaries and the correct
type. All four negative controls stayed clear. Five occurrences remain uncovered
(three organizations and two people). This small set shows no improvement.
A disjoint false positive has no overlap with any annotated span. That metric
cannot capture every overlong match.

To reproduce the independent report in PowerShell, run
`$env:PLIVOILE_BENCH='1'; npx vitest run src/bench/freshHoldout.test.ts --silent=false`.
For a baseline comparison, apply only the evaluation test to 5b5a783.
The regression thresholds preserve baseline performance. Keep this set frozen
and use new examples for future development.

## Installed hybrid and serialized copies

The checkout used the local 0.4.10 worker on the historical synthetic cases
with the same protocol as [the baseline](privacy-benchmark.md). This evaluates
the combined branches with an installed worker. It does not describe a shipped
build or measure the hybrid on the new independent set.

| Stage                                    | Covered occurrences | Complete positive cases | Disjoint false positives |
| ---------------------------------------- | ------------------: | ----------------------: | -----------------------: |
| Baseline automatic hybrid                |             454/503 |                 181/217 |                        8 |
| Combined automatic hybrid                |             480/503 |                 199/217 |                        8 |
| Baseline after accepting all suggestions |             462/503 |                 184/217 |                       23 |
| Combined after accepting all suggestions |             488/503 |                 202/217 |                       23 |

The automatic hybrid missed full coverage on 12 people, eight locations,
two addresses and one phone number. Only 469 matches had exact boundaries.
Accepting all 82 suggestions is a simulation. It raised false positives and
left seven fully exposed and eight partially exposed occurrences. Both TXT
and minimal DOCX readback reproduced these counts with zero refusals.
Checking active values cannot rule out unknown identifiers. Review the
original and copy together before sharing. Repeat on new fictional documents
and validate actual Office rendering separately.
