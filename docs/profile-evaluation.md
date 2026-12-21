# Accounting and audit review cues

Run `npx vitest run src/bench/profiles.test.ts --silent=false` with `PLIVOILE_BENCH=1`. The presets are identified by their existing category preferences. Matching custom settings behave the same way. No saved settings or vault schema change.

| Synthetic set   | Exact values found before | After | Suggestions before | After |
| --------------- | ------------------------: | ----: | -----------------: | ----: |
| Accounting      |                       2/4 |   4/4 |                  1 |     3 |
| Statutory audit |                       1/3 |   3/3 |                  1 |     3 |

The cases exposed four missing two-word names in shareholding and officer contexts. The additional four hits require review. Automatic protection is unchanged. No annotated negative control was flagged in the initial comparison. Added regression checks cover ambiguous roles, dictionary overrides and an existing project decision.

These cases informed the change and are now regression cases. They cannot establish accuracy on unseen files. Suggestion counts approximate review effort, not elapsed time. The rules only recognize narrow French contexts and can miss abbreviations, complex company names, amounts or dates. Keep the existing critical export checks and evaluate on an independently authored set before broadening the patterns.
