"""Explicit network-enabled provisioning. No document inputs are accepted."""

import argparse
import hashlib
import json
from pathlib import Path

from huggingface_hub import hf_hub_download

from plivoile_engine.gliner_detector import (
    MODEL_ID, MODEL_REVISION, WEIGHTS_SHA256, BACKBONE_ID, BACKBONE_REVISION,
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    target = parser.parse_args().directory.resolve()
    target.mkdir(parents=True, exist_ok=False)
    backbone = target / "backbone"
    for filename in ("gliner_config.json", "model.safetensors"):
        hf_hub_download(MODEL_ID, filename, revision=MODEL_REVISION, local_dir=target)
    for filename in ("config.json", "spm.model", "tokenizer_config.json"):
        hf_hub_download(BACKBONE_ID, filename, revision=BACKBONE_REVISION, local_dir=backbone)
    with (target / "model.safetensors").open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != WEIGHTS_SHA256:
            raise RuntimeError("Unexpected GLiNER weights digest.")
    config = target / "gliner_config.json"
    values = json.loads(config.read_text(encoding="utf-8"))
    if values["model_name"] != BACKBONE_ID:
        raise RuntimeError("Unexpected backbone configuration.")
    values["model_name"] = str(backbone)
    config.write_text(json.dumps(values), encoding="utf-8")


if __name__ == "__main__":
    main()
