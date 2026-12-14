# GLiNER FP32 validation

Independent process profiling of Torch and ONNX FP32 on Windows and Linux.
Use frozen PPB v2 core, long-context and extension A holdouts with unchanged
thresholds and labels. Compare exact category/span keys for every synthetic
case. Nonempty exact parity is a CI gate, not a production quality guarantee.
The reports include sampled RSS, initialization and timing; they are not
true peak memory measurements. INT8 remains experimental and disabled.
No user data, model redistribution, desktop integration or release.
