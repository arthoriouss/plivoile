"""Verify provisioned bytes and run POB under a Python socket guard."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from unittest.mock import patch

from prepare_paddle import MODELS, ASSETS
from plivoile_engine.ocr_benchmark import main


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, required=True)
    parser.add_argument("--font", type=Path, required=True)
    parser.add_argument("--tier", choices=("small", "medium"), required=True)
    args = parser.parse_args()
    root = args.directory
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    for suffix in ("det", "rec"):
        name = f"{args.tier}_{suffix}"
        record = manifest[name]
        if record["revision"] != MODELS[name]:
            raise RuntimeError("Unexpected model revision.")
        for asset in ASSETS:
            if hashlib.sha256((root / name / asset).read_bytes()).hexdigest() != record["sha256"][asset]:
                raise RuntimeError("Unexpected local model digest.")
    sys.argv = [sys.argv[0], "--font", str(args.font), "--tier", args.tier,
                "--det-model", str(root / (args.tier + "_det")),
                "--rec-model", str(root / (args.tier + "_rec"))]
    with patch("socket.socket.connect", side_effect=RuntimeError("Network disabled.")), patch(
        "socket.socket.connect_ex", side_effect=RuntimeError("Network disabled.")
    ):
        main()


if __name__ == "__main__":
    run()
