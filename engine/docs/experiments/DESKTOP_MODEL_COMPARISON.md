# Other models in the desktop pipeline

Question: would another model, alone or added to the current hybrid engine
(rules, Presidio business recognizers and `gliner-multi-v21`), cover more of
the synthetic benchmark once merged by the desktop rules (`src/hybrid.ts`)?

Candidates, all downloaded at a pinned revision into a folder outside the
repository and run offline on CPU:

- [Anonym-IA/V2-camembert-ner-pii-french](https://huggingface.co/Anonym-IA/V2-camembert-ner-pii-french/tree/b39848ccac582505a33dc859084f49a27bcd1402):
  MIT, 445 MB SafeTensors, weights digest checked.
- [knowledgator/gliner-pii-base-v1.0](https://huggingface.co/knowledgator/gliner-pii-base-v1.0/tree/61726e0ad791dcab3e29339bbec3ad42ded65641):
  Apache-2.0, 665 MB ONNX graph, DeBERTa-v3-small backbone, queried with
  the same labels and windows as `gliner-multi-v21`.
- `nvidia/gliner-PII` and `urchade/gliner_multi_pii-v1` were not run: they
  only publish pickle-format weights.

Each model's candidates were recorded on the 496 cases, then merged with the
rules exactly as the application does. Their candidates follow the
model-only policy: a date with no birth context or a lowercase name is a hint.

| Pipeline            | Covered | Holdout | False positives |
| ------------------- | ------- | ------- | --------------- |
| Rules               | 81.3%   | 75.0%   | 16              |
| Hybrid (current)    | 91.8%   | 90.1%   | 16              |
| Rules + CamemBERT   | 85.8%   | 82.1%   | 60              |
| Rules + GLiNER-PII  | 89.5%   | 87.9%   | 41              |
| Hybrid + CamemBERT  | 92.2%   | 90.5%   | 59              |
| Hybrid + GLiNER-PII | 92.7%   | 91.8%   | 41              |
| Hybrid + both       | 93.1%   | 92.2%   | 83              |

GLiNER-PII adds 9 of 989 occurrences to the hybrid engine for 25 more false
positives, mostly ledger account numbers (411000, 607000) and capitalised
words (BONJOUR, Journal). CamemBERT adds less for more noise. Neither gain
justifies a second model of 445 to 665 MB, its start-up time and memory, and
its licence and provenance review. The current engine stays; rule work on
OCR noise brought more (89.5% to 91.8%) at no cost.

Limits: synthetic corpus only; candidates were reviewed on both splits; the
figures do not measure speed or memory, and say nothing about real documents.

See also [OpenAI Privacy Filter compared with GLiNER](../../../docs/privacy-filter-comparison.md).
