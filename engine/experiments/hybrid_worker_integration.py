"""Exercise the actual hybrid subprocess using fixed synthetic requests."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-directory", type=Path, required=True)
    directory = parser.parse_args().model_directory
    with (directory / "model.onnx").open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    entry = Path(__file__).resolve().parents[1] / "hybrid_worker_entry.py"
    texts = ("Mme Élodie Brume. Contact : test@example.invalid",
             "Matricule RH-42. Dossier AB-205.", "")
    payload = b"".join(json.dumps({"protocol_version": 1, "operation": "analyze",
                                   "text": text}).encode("ascii") + b"\n" for text in texts)
    result = subprocess.run([sys.executable, "-I", str(entry), "--model-directory",
                             str(directory), "--graph-sha256", digest],
                            input=payload, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=120, check=True)
    if len(result.stdout) > 3 * 1_048_576:
        raise RuntimeError("Unexpected response size.")
    responses = [json.loads(line) for line in result.stdout.splitlines()]
    if len(responses) != len(texts):
        raise RuntimeError("Unexpected response count.")
    sources = set()
    for response, text in zip(responses, texts, strict=True):
        if set(response) != {"protocol_version", "offset_encoding", "detections"}:
            raise RuntimeError("Unexpected response shape.")
        if response["protocol_version"] != 1 or response["offset_encoding"] != "utf16":
            raise RuntimeError("Unexpected protocol.")
        boundaries = {len(text[:i].encode("utf-16-le")) // 2 for i in range(len(text) + 1)}
        for hit in response["detections"]:
            if (hit["start"] not in boundaries or hit["end"] not in boundaries
                    or hit["start"] >= hit["end"]):
                raise RuntimeError("Invalid UTF-16 candidate.")
            sources.add(hit["detector"])
    if sources != {"fr-rules", "presidio-business-fr", "gliner-multi-v21"}:
        raise RuntimeError("Missing or unexpected hybrid detector.")
    if responses[-1]["detections"]:
        raise RuntimeError("Empty input produced candidates.")
    print("Persistent three-detector hybrid IPC smoke passed.")


if __name__ == "__main__":
    main()
