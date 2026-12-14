# French CamemBERT PII experiment

Candidate: [Anonym-IA/V2-camembert-ner-pii-french](https://huggingface.co/Anonym-IA/V2-camembert-ner-pii-french/tree/b39848ccac582505a33dc859084f49a27bcd1402), published as MIT, 445 MB SafeTensors. The author's reported F1 is not a PPB result. The model was trained using legal synthetic text and a French PII dataset; training provenance and redistribution obligations need review before shipping.

Explicit provisioning downloads only the seven pinned model/tokenizer files into a new directory outside the repo. Weight digest is checked. Offline inference uses CPU, local files, no remote code, and SafeTensors only. Offline environment flags are not an OS-level network sandbox.

The adapter uses the Transformers fast-tokenizer token-classification pipeline with simple aggregation, a 512-token window and 64-token stride. It maps selected labels to PPB, joins adjacent complementary name components and adjacent address components conservatively, and retains partial candidates. Standalone cities are LOC. Other labels are explicitly excluded from this experimental PPB policy; this is not a general-purpose privacy filter. Argmax scores are uncalibrated. No tuning on public holdout.

The existing GLiNER benchmark accepts --camembert-directory and compares all 15 nonempty combinations of the four detectors using cached individual candidates. Existing calls without that flag retain seven configurations. CPU timing and shared-process RSS remain diagnostic, not isolated peak memory or union latency. The existing Linux model CI runs PPB v1/v2 dev/holdout and v2 long-context holdout with the additional model. Core tests remain dependency-free. Real Windows model tests, long-token overflow verification and actual export leakage tests are still outstanding.

No desktop integration, model redistribution, production policy or release.
