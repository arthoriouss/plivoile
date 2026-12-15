# GLiNER FP16 and INT8 graphs against FP32

The FP32 graph is 1,104 MB of the 2,030 MB staged engine, close to the 2 GB
NSIS data limit. `onnx_variants.py` converts the FP32 export to:

- FP16, with float32 inputs and outputs kept;
- dynamic INT8, with QInt8 weights.

Each variant's graph stays `model.onnx` beside the exported tokenizer. The
`experiment-onnx-variants.yml` workflow measures every graph in a fresh
process on Windows, using the PPB holdouts with unchanged labels and thresholds.

## Results (Windows, run 49523834576)

| Suite        | Graph | MB   | Exact recall | Exact precision | Lost | Added | Load s | RSS MB |
| ------------ | ----- | ---- | ------------ | --------------- | ---- | ----- | ------ | ------ |
| core         | FP32  | 1104 | 0.400        | 0.549           | -    | -     | 9.0    | 1786   |
| core         | FP16  | 553  | 0.400        | 0.549           | 0    | 0     | 8.4    | 1431   |
| core         | INT8  | 333  | 0.000        | -               | 51   | 0     | 7.9    | 967    |
| long-context | FP32  | 1104 | 0.486        | 0.567           | -    | -     | 10.2   | 1838   |
| long-context | FP16  | 553  | 0.500        | 0.583           | 1    | 1     | 8.9    | 1474   |
| long-context | INT8  | 333  | 0.000        | -               | 60   | 0     | 7.9    | 1009   |
| extension-a  | FP32  | 1104 | 0.500        | 0.636           | -    | -     | 9.8    | 1784   |
| extension-a  | FP16  | 553  | 0.500        | 0.636           | 0    | 0     | 9.2    | 1430   |
| extension-a  | INT8  | 333  | 0.000        | -               | 33   | 0     | 7.8    | 967    |

## Reading

- **FP16** halves the graph and lowers sampled RSS by about 350 MB.
  - It keeps every candidate on `core` and `extension-a`.
  - On `long-context` it differs once, in the synthetic case `v2-h19`. FP32 returned a PER span that includes a job title before the name; FP16 returns the name alone. Exact recall and precision rise slightly as a result.
  - This is the only difference, and it was reviewed by hand rather than proven equivalent.
- **INT8** (dynamic quantization of the whole graph) detects nothing on any suite. It must not be used. A partial quantization that excludes the backbone attention would need a separate experiment.
- The first run gave FP16 the same zero result because the variant directory lacked the exported tokenizer with the GLiNER special tokens. `companions()` now copies every file exported beside the graph.
