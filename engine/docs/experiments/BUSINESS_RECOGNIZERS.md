# French business recognizer experiment

This adds a separate local Presidio EntityRecognizer for five PPB categories:
postal addresses (ADR), date of birth (DOB), employee IDs (EMP), social
security numbers (NIR), and private document references (REF). It is registered
in a separate AnalyzerEngine and reuses the already loaded French spaCy engine.
The original Presidio/spaCy detector is unchanged in behavior. No remote
recognizer or new dependency is introduced.

IDs and dates need nearby explicit French field labels. The address heuristic
recognizes numbered street addresses with common street types, optional city
and postal code. Ordinary financial amounts, ledger accounts and dates are not
targets by default. Numeric references and dates can still be ambiguous;
context-free IDs, OCR damage, multiline addresses, lowercase place names and
unusual formatting are not comprehensively handled. NIR format is recognized
without requiring a valid checksum: malformed identifiers can still be
sensitive. Scores are heuristic and not exposed as calibrated confidence.

The dependency-free tests use new synthetic strings. Real Presidio integration
tests verify registry isolation and parity with the pure rules on synthetic
inputs, on Windows and Linux. The existing Linux model experiment adds
--business-recognizers to measure all 31 nonempty combinations of the five
detectors, keeping the previous 15 baseline configurations. Run reports
separate development and public holdout; the latter is already public and is
not an independent blind test. Do not select thresholds or patterns against
holdout scores. The corpus is unmodified.

This is candidate detection, not span conflict resolution, export approval,
document restoration or a guarantee of confidentiality. No production desktop
changes, new dependencies or release.
