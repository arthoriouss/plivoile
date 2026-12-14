# Windows engine staging pilot

Create a fixed-location local staging directory from the trusted CI CPython
runtime and hash-resolved experimental environment. Stage the engine source,
installed French spaCy model, and locally exported GLiNER FP32 graph and
backbone. Record SHA256 and length of every staged file and reject missing,
modified or unexpected files. Run a synthetic smoke check using the staged
interpreter with offline flags. No model or runtime archive is published.

This is a staging feasibility experiment, not a relocatable or signed
installer. The model configuration contains the staging path. A manifest
stored beside the files is an integrity inventory, not authentication
against an attacker who can modify both. Signed provenance, relocation,
complete dependency licensing, clean-machine installation, update integrity,
OS isolation and OCR packaging remain outstanding. No production launch
or desktop configuration changes. Windows CI pending.
