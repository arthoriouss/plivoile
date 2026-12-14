"""Provision official pinned OCR models before any document inference."""
import argparse
import hashlib
import json
from pathlib import Path
from huggingface_hub import hf_hub_download

MODELS = {
    "small_det": "106c97591b235f607453300d9fc8c1cad1b25488",
    "small_rec": "7481a5c59d744ffa265b4e76b089a097cf656143",
    "medium_det": "8e0f56fb2ef86b461d99cfc7ac5c137738985f61",
    "medium_rec": "e5a92bcbc5cc1b494628e458d267778f0704fd7c",
}
KNOWN_WEIGHTS = {
    "small_det": "5043d4ccc8d63402ccea8feefcee4db57077431a873e78d2191836a178a492da",
    "medium_rec": "1b01c79a914587933f615569e75de54f2e638ebb5d3f3b3c1b38c24ede8c7319",
}
ASSETS = ("inference.json", "inference.pdiparams", "inference.yml")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True)
    root = parser.parse_args().directory.resolve()
    root.mkdir(parents=True, exist_ok=False)
    manifest = {}
    for model, revision in MODELS.items():
        repo = "PaddlePaddle/PP-OCRv6_" + model
        folder = root / model
        folder.mkdir()
        hashes = {}
        for name in ASSETS:
            path = Path(hf_hub_download(repo, name, revision=revision))
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            if name == "inference.pdiparams" and model in KNOWN_WEIGHTS:
                if digest != KNOWN_WEIGHTS[model]:
                    raise RuntimeError("Unexpected published OCR weight digest.")
            (folder / name).write_bytes(data)
            hashes[name] = digest
        manifest[model] = {"repo": repo, "revision": revision, "sha256": hashes}
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
