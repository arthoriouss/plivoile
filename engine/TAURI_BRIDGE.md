# Debug-only Tauri engine bridge

A narrow debug command checks a fixed synthetic input through the existing
one-shot Python worker. The frontend receives only a boolean; no user
document, file path, environment argument or arbitrary command is accepted.
Set PLIVOILE_DEV_PYTHON to a trusted absolute interpreter path before
launching the debug app. The entry script is fixed to the developer checkout.
Bound stdout, discard stderr, time out and clean up the child. Validate the
entire expected synthetic response. The release invoke handler remains
unchanged; no capability permissions are widened.

This is deliberately not the production persistent worker. The frontend
helper is not wired into the review/export screen. Desktop CI exercises the
Rust check with synthetic data; debug command invocation needs manual
verification. Verified interpreter and model packaging, process-tree
isolation, general response validation, cancellation, and document review
integration remain prerequisites. No client data or release.
