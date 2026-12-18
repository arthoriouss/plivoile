# Windows engine staging and relocation pilot

Stage the trusted CI CPython runtime, hash-resolved dependencies and the
locally exported GLiNER graph and backbone. Staging refuses build-only and
experiment-only packages (PyTorch, gliner, transformers, Presidio, spaCy).
Record SHA256 and length of every staged file. Use a relative backbone
reference resolved from the model directory in the dedicated smoke process.
Move the entire staging tree to a path containing spaces, remove the
provisioning directories, verify the unchanged manifest and run the smoke
with the relocated interpreter and offline flags.

This is a relocation feasibility test, not a signed installer or proof of
independence from the CI machine's system DLLs. The manifest is not a
signature. The staged hybrid entry is included, but a general launcher must
set its working directory to the verified model folder. Clean-machine
installation, OCR packaging, dependency licenses, signed provenance and
OS isolation remain outstanding. No runtime or weights are published.
