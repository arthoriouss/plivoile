"""Integrity inventory for a trusted, locally staged engine; not a signature."""
import hashlib
import json
from pathlib import Path

MANIFEST = "engine-manifest.json"


def inventory(root: Path):
    records = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or path.is_junction():
            raise ValueError("Linked staging path is unsupported.")
        if path.is_file() and path != root / MANIFEST:
            with path.open("rb") as stream:
                records[path.relative_to(root).as_posix()] = {
                    "bytes": path.stat().st_size,
                    "sha256": hashlib.file_digest(stream, "sha256").hexdigest(),
                }
    if not records:
        raise ValueError("Empty engine staging directory.")
    return records


def write_manifest(root: Path):
    path = root / MANIFEST
    with path.open("x", encoding="utf-8") as stream:
        json.dump({"version": 1, "files": inventory(root)}, stream, indent=2, sort_keys=True)


def verify_manifest(root: Path):
    path = root / MANIFEST
    if path.is_symlink() or not path.is_file():
        raise ValueError("Missing staging manifest.")
    expected = json.loads(path.read_text(encoding="utf-8"))
    if expected != {"version": 1, "files": inventory(root)}:
        raise ValueError("Engine staging integrity check failed.")


# They export the GLiNER graph at build time; the shipped engine runs it with
# onnxruntime and tokenizers only (gliner_onnx.py). Presidio and spaCy are
# experiment-only: the shipped business rules are plain regexes.
BUILD_ONLY_PACKAGES = ("torch", "gliner", "transformers", "presidio_analyzer",
                       "spacy", "fr_core_news_md", "phonenumbers")


def check_runtime_packages(site: Path):
    present = [name for name in BUILD_ONLY_PACKAGES if (site / name).exists()]
    if present:
        raise RuntimeError("Stage from the runtime environment, without " + ", ".join(present) + ".")
