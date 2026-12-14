"""Check a relocated Windows staging runtime without inherited dev paths."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


def run(root):
    root = root.resolve(strict=True)
    interpreter = root / "runtime" / "python.exe"
    smoke = root / "smoke.py"
    if not interpreter.is_file() or not smoke.is_file():
        raise ValueError("Incomplete staged runtime.")
    with TemporaryDirectory(prefix="plivoile-clean-") as directory:
        clean = Path(directory)
        cache = clean / "cache"
        cache.mkdir()
        # A fresh user cache and no inherited PATH/PYTHONPATH, virtualenv,
        # proxy or credential environment. This is not a clean Windows VM.
        env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR")
               if key in os.environ}
        env.update({
            "PATH": str(interpreter.parent),
            "TEMP": str(clean), "TMP": str(clean),
            "HOME": str(clean), "USERPROFILE": str(clean),
            "HF_HOME": str(cache),
            "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1",
            "HF_HUB_DISABLE_TELEMETRY": "1",
            "OMP_NUM_THREADS": "2", "MKL_NUM_THREADS": "2",
        })
        command = [str(interpreter), "-I", "-B", str(smoke)]

        def invoke():
            return subprocess.run(command, cwd=clean, env=env,
                                  stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL, timeout=180).returncode

        if invoke() != 0:
            raise RuntimeError("Clean-environment staged engine smoke failed.")
        marker = root / "unexpected-test-file.txt"
        try:
            with marker.open("x", encoding="ascii") as stream:
                stream.write("synthetic integrity test")
        except FileExistsError:
            raise RuntimeError("Unexpected existing staging test marker.") from None
        try:
            if invoke() == 0:
                raise RuntimeError("Unexpected staging file was accepted.")
        finally:
            marker.unlink()
        if invoke() != 0:
            raise RuntimeError("Restored staging integrity check failed.")
        print("Clean-environment smoke and unexpected-file rejection passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    run(parser.parse_args().root)
