"""Stage a Windows CI Python runtime and provisioned models for relocation testing."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import sys
import sysconfig

from plivoile_engine.staging_manifest import write_manifest, verify_manifest
from plivoile_engine import vc_runtime


RUNTIME_FILES = {"python.exe", "pythonw.exe", "license.txt"}
# C++ headers, CMake files and import libraries serve native extension builds,
# never the interpreter at run time. Licenses stay in the dist-info folders.
BUILD_ONLY_DIRS = {"include", "share"}


def build_only(directory, names):
    ignored = {n for n in names if n == "__pycache__"}
    if Path(directory).name == "torch":
        ignored |= {n for n in names if n in BUILD_ONLY_DIRS}
    if Path(directory).parent.name == "torch" or Path(directory).name == "lib":
        ignored |= {n for n in names if n.lower().endswith(".lib")}
    return ignored


def stage(destination, source_model, graph):
    if sys.platform != "win32" or sys.prefix == sys.base_prefix:
        raise RuntimeError("Run in a trusted Windows virtual environment.")
    destination = destination.resolve()
    destination.mkdir(parents=True, exist_ok=False)
    runtime = destination / "runtime"
    runtime.mkdir()
    base = Path(sys.base_prefix)
    # Interpreter, its DLLs and license only: the base folder of a CI Python
    # may also hold its own setup program.
    for path in base.iterdir():
        name = path.name.lower()
        if path.is_file() and (name in RUNTIME_FILES or name.endswith(".dll")):
            shutil.copy2(path, runtime / path.name)
    shutil.copytree(base / "DLLs", runtime / "DLLs")
    shutil.copytree(base / "Lib", runtime / "Lib",
                    ignore=shutil.ignore_patterns("site-packages", "__pycache__", "test", "tests"))
    shutil.copytree(Path(sysconfig.get_path("purelib")), runtime / "Lib" / "site-packages",
                    ignore=build_only)
    engine = Path(__file__).resolve().parents[1]
    shutil.copytree(engine / "src", destination / "src",
                    ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy2(engine / "sidecar_entry.py", destination / "sidecar_entry.py")
    shutil.copy2(engine / "hybrid_worker_entry.py", destination / "hybrid_worker_entry.py")
    shutil.copy2(Path(__file__).with_name("staged_engine_smoke.py"), destination / "smoke.py")
    target = destination / "models" / "gliner"
    shutil.copytree(graph, target, ignore=shutil.ignore_patterns(".cache", "__pycache__"))
    shutil.copytree(source_model / "backbone", target / "backbone",
                    dirs_exist_ok=True, ignore=shutil.ignore_patterns(".cache"))
    config = target / "gliner_config.json"
    values = json.loads(config.read_text(encoding="utf-8"))
    values["model_name"] = "./backbone"
    config.write_text(json.dumps(values), encoding="utf-8")
    if not (runtime / "python.exe").is_file() or not (target / "model.onnx").is_file():
        raise RuntimeError("Incomplete staged engine.")
    # A fresh Windows has no Visual C++ Redistributable: ship what is imported.
    vc_runtime.bundle(destination, runtime)
    write_manifest(destination)
    verify_manifest(destination)
    # The release build embeds this digest as PLIVOILE_ENGINE_MANIFEST_SHA256.
    manifest = (destination / "engine-manifest.json").read_bytes()
    print("engine-manifest.json sha256:", hashlib.sha256(manifest).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, required=True)
    parser.add_argument("--source-model", type=Path, required=True)
    parser.add_argument("--graph", type=Path, required=True)
    args = parser.parse_args()
    stage(args.destination, args.source_model, args.graph)


if __name__ == "__main__":
    main()
