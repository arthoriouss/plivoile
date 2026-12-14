# Real PP-OCRv6 experiment

Compare Small and Medium against the existing synthetic POB. Official
PaddlePaddle repositories are pinned to immutable revisions. Two published
weight SHA256 values are checked during provisioning; remaining asset
digests are recorded from the pinned downloads and rechecked before
inference (not independently pinned yet). No model weights in the repo.
CPU, local directories, disabled source checks and Python socket guard;
not an OS sandbox. oneDNN disabled for compatibility. Linux model CI only,
Windows and full spatial/PII evaluation remain outstanding. Model and
dependency redistribution review is required. No client input or export.
