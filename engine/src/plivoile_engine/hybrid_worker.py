"""Experimental persistent three-detector worker with no rules-only fallback."""
import argparse
from contextlib import redirect_stdout
import hashlib
from pathlib import Path
import re
import sys

from .detection import CombinedDetector, FrenchRules
from .persistent_sidecar import ERROR, serve_frames


def build_hybrid(directory: Path, expected_sha256: str):
    directory = directory.resolve(strict=True)
    if not re.fullmatch(r"[a-f0-9]{64}", expected_sha256):
        raise ValueError("Invalid expected graph digest.")
    with (directory / "model.onnx").open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected_sha256:
            raise ValueError("Unexpected ONNX graph digest.")
    from .business_recognizers import FrenchBusinessRules
    from .onnx_gliner import OnnxDetector

    # No spaCy or Presidio: the business rules are plain regexes.
    business = FrenchBusinessRules()
    gliner = OnnxDetector(directory, "model.onnx")
    # Keep every candidate and detector identity. Review grouping is a
    # separate step; the preferred-only diagnostic is never used here.
    return CombinedDetector((FrenchRules(), business, gliner))


def run(stdin, stdout, factory):
    try:
        # Keep Python-level diagnostic stdout away from the protocol.
        with redirect_stdout(sys.stderr):
            detector = factory()
    except Exception:
        stdout.write(ERROR)
        stdout.flush()
        return 1
    with redirect_stdout(sys.stderr):
        return serve_frames(stdin, stdout, detector)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-directory", type=Path, required=True)
    parser.add_argument("--graph-sha256", required=True)
    args = parser.parse_args()
    def restricted_detector():
        from .worker_guard import install, restrict_files, restrict_network
        install(restrict_network)
        detector = build_hybrid(args.model_directory, args.graph_sha256)
        install(restrict_files)
        return detector

    return run(sys.stdin.buffer, sys.stdout.buffer, restricted_detector)
