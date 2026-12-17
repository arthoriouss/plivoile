"""Stage a Windows CI Python runtime and provisioned models for relocation testing.

Run with the runtime environment (requirements-runtime.in), not the build one.
"""
import argparse
import hashlib
import json
import py_compile
from pathlib import Path
import shutil
import sys
import sysconfig
import tempfile
import zipfile

from plivoile_engine.staging_manifest import check_runtime_packages, write_manifest, verify_manifest
from plivoile_engine import vc_runtime


RUNTIME_FILES = {"python.exe", "pythonw.exe", "license.txt"}


def build_only(directory, names):
    # Import libraries serve native extension builds, never the interpreter.
    ignored = {n for n in names if n == "__pycache__"}
    if Path(directory).name == "lib":
        ignored |= {n for n in names if n.lower().endswith(".lib")}
    return ignored


def pack_stdlib(source, archive):
    """Pack the standard library as compiled modules in pythonXY.zip.

    The interpreter puts this archive first on sys.path, as in the official
    embeddable distribution: one file instead of about 740 to install.
    """
    skipped = {"site-packages", "__pycache__", "test", "tests"}
    with zipfile.ZipFile(archive, "x", zipfile.ZIP_DEFLATED) as bundle, \
            tempfile.TemporaryDirectory() as work:
        compiled = Path(work) / "module.pyc"
        for path in sorted(source.rglob("*")):
            name = path.relative_to(source)
            if skipped.intersection(name.parts) or not path.is_file():
                continue
            if path.suffix != ".py":
                bundle.write(path, name.as_posix())
                continue
            py_compile.compile(path, cfile=compiled, dfile=name.as_posix(), doraise=True,
                               invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)
            bundle.write(compiled, name.with_suffix(".pyc").as_posix())


def stage(destination, source_model, graph):
    if sys.platform != "win32" or sys.prefix == sys.base_prefix:
        raise RuntimeError("Run in a trusted Windows virtual environment.")
    site = Path(sysconfig.get_path("purelib"))
    check_runtime_packages(site)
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
    pack_stdlib(base / "Lib", runtime / f"python{sys.version_info.major}{sys.version_info.minor}.zip")
    shutil.copytree(site, runtime / "Lib" / "site-packages",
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
