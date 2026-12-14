"""Explicit network provisioning; accepts no document input."""

import argparse
from pathlib import Path

from huggingface_hub import hf_hub_download

from plivoile_engine.camembert_detector import ASSETS, MODEL_ID, MODEL_REVISION, verify_assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    target = parser.parse_args().directory.resolve()
    target.mkdir(parents=True, exist_ok=False)
    for filename in ASSETS:
        hf_hub_download(MODEL_ID, filename, revision=MODEL_REVISION, local_dir=target)
    verify_assets(target)


if __name__ == "__main__":
    main()
