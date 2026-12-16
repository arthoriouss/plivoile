# Documentation du moteur expérimental

Rien de ce dossier n’est livré dans le pilote 0.1. Ces notes décrivent les expériences du moteur Python, chacune avec son périmètre et ses limites. Le pilote livré est décrit dans le [README](../../README.md).

Les workflows associés portent le préfixe `experiment-` dans `.github/workflows`. Ils se déclenchent sur les PRs qui touchent leurs fichiers, ou à la main.

## Détection et bancs d’essai

- [French detection: experimental baseline](DETECTION.md)
- [Plivoile Privacy Benchmark](BENCHMARK.md)
- [PPB v2 pilot](BENCHMARK_V2.md)
- [PPB v2 extension A](BENCHMARK_EXTENSION_A.md)
- [PPB — extension B](BENCHMARK_EXTENSION_B.md)
- [Document roundtrip benchmark pilot](DOCUMENT_ROUNDTRIP.md)
- [NLP review alpha panel](NLP_REVIEW_ALPHA.md)

## Word

- [DOCX read-only inventory](DOCX_EXTRACTION.md)
- [DOCX reversible text-run pilot](DOCX_REVERSIBLE.md)
- [Edited DOCX restoration pilot](DOCX_EDITED_RESTORE.md)
- [Révision Word expérimentale](DOCX_REVIEW_ALPHA.md)
- [Authenticated Word workspace pilot](WORD_WORKSPACE_ALPHA.md)
- [Office known-value residual diagnostics](OFFICE_RESIDUAL.md)

## Excel

- [XLSX read-only inventory](XLSX_EXTRACTION.md)
- [XLSX reversible copy pilot](XLSX_REVERSIBLE.md)
- [Shared and rich XLSX string edits](XLSX_SHARED_STRINGS.md)
- [Excel review roundtrip pilot](XLSX_REVIEW_ALPHA.md)
- [Coffre Excel expérimental](XLSX_WORKSPACE_ALPHA.md)

## PDF et OCR

- [Native PDF extraction pilot](PDF_EXTRACTION.md)
- [PDF spatial and residual diagnostics](PDF_SPATIAL.md)
- [PDF OCR review pipeline pilot](PDF_OCR_PIPELINE.md)
- [Raster-only PDF copy pilot](PDF_RASTER_REDACTION.md)
- [Interface PDF expérimentale](PDF_REVIEW_UI_ALPHA.md)
- [Windows PaddleOCR PDF integration pilot](PADDLE_PDF_WINDOWS.md)

## Espace de travail chiffré

- [Encrypted workspace snapshot pilot](WORKSPACE_VAULT.md)
- [Local workspace dialog pilot](WORKSPACE_INTERFACE.md)

## Worker local, pont Tauri et Windows

- [Experimental one-shot sidecar protocol](SIDECAR_PROTOCOL.md)
- [Persistent local worker pilot](PERSISTENT_SIDECAR.md)
- [Persistent hybrid worker](HYBRID_WORKER.md)
- [Environnement du worker hybride](WORKER_ENVIRONMENT.md)
- [Debug-only Tauri engine bridge](TAURI_BRIDGE.md)
- [Debug persistent Rust hybrid host](RUST_HYBRID_HOST.md)
- [Windows engine staging and relocation pilot](WINDOWS_ENGINE_STAGING.md)
- [Validation du runtime Windows déplacé](WINDOWS_CLEAN_SMOKE.md)

## Expériences de modèles

Scripts et dépendances dans [engine/experiments](../experiments/README.md).

- [French business recognizer experiment](experiments/BUSINESS_RECOGNIZERS.md)
- [French CamemBERT PII experiment](experiments/CAMEMBERT.md)
- [Other models in the desktop pipeline](experiments/DESKTOP_MODEL_COMPARISON.md)
- [NLP evaluation on PPB extension A](experiments/EXTENDED_NLP.md)
- [Local GLiNER experiment](experiments/GLINER.md)
- [Hybrid review policy v1](experiments/HYBRID_REVIEW.md)
- [Isolated CPU profiles](experiments/ISOLATED_PROFILES.md)
- [POB layout pilot](experiments/OCR_EXTENDED.md)
- [Plivoile OCR benchmark pilot](experiments/OCR_PILOT.md)
- [GLiNER FP32 validation](experiments/ONNX_FP32_VALIDATION.md)
- [GLiNER ONNX quantization pilot](experiments/ONNX_PILOT.md)
- [GLiNER FP16 and INT8 graphs against FP32](experiments/ONNX_VARIANTS.md)
- [Real PP-OCRv6 experiment](experiments/PADDLE_REAL.md)
