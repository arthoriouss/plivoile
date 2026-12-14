# GLiNER ONNX quantization pilot

Use the existing pinned multilingual GLiNER checkpoint, its upstream ONNX
export API and dynamic INT8 conversion. Evaluate the original Torch model,
FP32 ONNX and INT8 ONNX with the same labels, windowing and threshold on
PPB v2 development inputs. Report exact candidate additions/losses, aggregate
PPB metrics, graph sizes and diagnostic timing. The experimental CI is Linux
CPU; Windows and independently isolated RAM profiling remain outstanding.

Export compatibility and candidate quality are pending CI; quantization can
reduce recall or even slow inference, and no optimized model is enabled by
default. Do not select thresholds on holdout. The report is exploratory and
cannot approve export. No graph/weights committed or redistributed. Only
trusted provisioned assets and synthetic data; offline flags are not a
network sandbox. The existing detector and desktop behavior are unchanged.
