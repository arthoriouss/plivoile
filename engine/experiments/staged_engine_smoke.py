"""Fixed synthetic smoke check using the staged interpreter and local models."""
from pathlib import Path
import os
import sys

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root / "src"))

from plivoile_engine.staging_manifest import verify_manifest
from plivoile_engine.detection import FrenchRules
from plivoile_engine.nlp import PresidioFrenchDetector
from plivoile_engine.onnx_gliner import OnnxDetector


def main():
    if Path(sys.prefix).resolve() != (root / "runtime").resolve():
        raise RuntimeError("Unexpected interpreter prefix.")
    verify_manifest(root)
    sample = "Mme Élodie Brume. Contact : test@example.invalid"
    rules = FrenchRules().detect(sample)
    if not any(h.kind == "EMAIL" for h in rules):
        raise RuntimeError("Rules smoke failed.")
    business = PresidioFrenchDetector().business_detector().detect("Matricule RH-42")
    if not any(h.kind == "EMP" for h in business):
        raise RuntimeError("Business smoke failed.")
    # Resolve the staged relative backbone against the verified model folder.
    # This process is dedicated to the smoke test; no concurrent cwd changes.
    model_dir = root / "models" / "gliner"
    os.chdir(model_dir)
    model = OnnxDetector(model_dir, "model.onnx")
    if not model.detect(sample):
        raise RuntimeError("ONNX smoke returned no candidates.")
    print("Staged Windows runtime and local model smoke passed.")


if __name__ == "__main__":
    main()
