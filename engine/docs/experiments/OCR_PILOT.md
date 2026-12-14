# Plivoile OCR benchmark pilot

The initial baseline uses Tesseract 5 and French language data from the CI
runner's Ubuntu packages. Four synthetic texts rendered at two rotations
measure whitespace-normalized CER/WER and recovery of values detectable
by the existing deterministic rules before OCR. This is not a full PII,
layout, polygon accuracy or export leakage benchmark.

The PP-OCRv6 adapter targets Small, Medium and Tiny with explicit local
detection/recognition directories and CPU. See the official model list:
https://www.paddleocr.ai/latest/en/version3.x/algorithm/PP-OCRv6/PP-OCRv6.html
The optional Paddle requirements are separate. Real Paddle execution is
not in CI yet: model revision, hashes, local asset provenance, CPU backend
compatibility and offline enforcement must be validated before enabling
it. Do not use client images. The adapter does not request model downloads,
but local paths alone do not guarantee network isolation.

From engine, in the experimental environment, run the benchmark with
--font and either --tesseract or --det-model and --rec-model. Only synthetic
images generated in memory are accepted by the benchmark CLI. No image
or recognized text is printed. OCR regions are line-level for Paddle and
word-level for Tesseract; not character redaction coordinates. No desktop
integration, document masking, production OCR or redistribution.
