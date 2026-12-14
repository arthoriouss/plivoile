# NLP evaluation on PPB extension A

Evaluate all five detectors, their 31 nonempty unions and both hybrid
review diagnostics on the frozen 48-scenario extension A. Keep v1, v2
pilot and long-context reports unchanged. The original extension corpus
is not edited by this PR. No new dependencies or detector tuning.

Run the existing multi-model CLI with --corpus extension-a --split dev
or --split holdout, --suite core and all model/recognizer options. The
existing experimental CI provisions the same model assets and records
aggregate reports separately for each split.

This tests generalization to newly authored synthetic scenarios, not a
blind or independent real-world validation. The policy was developed
using the earlier public results; do not tune against extension holdout.
A privately maintained independent test set, annotation review and
end-to-end file leakage checks remain outstanding. CI pending.
