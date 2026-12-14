# Local workspace dialog pilot

The French desktop UI can explicitly select a source document and exact
pseudonymized copy, seal a versioned workspace snapshot, and save it using
the existing native dialog. Restore only against the exact copy digest.
Use fixed output names and the existing no-overwrite write path, with no
directory or filesystem permission expansion. No browser download for this
dialog. The vault fits the existing 5 MB native limit. The restored file
extension is selected from the exact-copy filename, not authenticated type
metadata. Do not treat this dialog as a file validator or anonymizer.

No auto-persistence, edited-copy restoration, workspace registry, production
release or connection to the new Python engine. Use synthetic data only.
The old mission vault remains unchanged. Keep encrypted vaults and originals
outside AI workspaces. Memory clearing is best effort. Native save dialog
requires manual desktop validation in addition to CI.
