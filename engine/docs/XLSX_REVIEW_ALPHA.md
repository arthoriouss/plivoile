# Excel review roundtrip pilot

Connect worksheet inventory (including part locators and hidden sheets),
an injected detector, explicit whole-cell review selection, existing
shared and inline string rewrites, known-value residual diagnostics and
byte-exact restoration. Shared strings require every reference to be
selected; stale plans and unsupported cells fail closed. Tokens are random
and scoped to this copy. Known residual values include unselected
candidates, not only replaced cell contents.

This is a backend integration, not the native Excel UI. Partial cell
replacement, formula rewriting, edited-copy restoration, authenticated
vault persistence and exhaustive package inspection remain outstanding.
The test uses a synthetic detector and fixtures. A residual report is
mandatory but never authorizes export; even zero matches can miss data.
No release.
