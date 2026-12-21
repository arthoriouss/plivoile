import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class WorkerGuardTests(unittest.TestCase):
    def test_analysis_rejects_unrelated_io_in_isolated_process(self):
        script = """
import os, socket, subprocess, sys
from plivoile_engine.worker_guard import install, restrict_network, restrict_files
from plivoile_engine.detection import FrenchRules
install(restrict_network)
detector = FrenchRules()
install(restrict_files)
for action in (socket.socket, lambda: open('unrelated', 'rb'),
               lambda: open('new', 'wb'), lambda: os.listdir('.'),
               lambda: os.remove('unrelated'),
               lambda: subprocess.Popen([sys.executable, '-V'])):
    try:
        action()
    except PermissionError:
        continue
    raise RuntimeError()
assert detector.detect('test@example.invalid')
"""
        with tempfile.TemporaryDirectory() as work:
            marker = Path(work) / "unrelated"
            marker.write_bytes(b"synthetic")
            env = dict(os.environ, PYTHONPATH=str(Path(__file__).resolve().parents[1] / "src"))
            result = subprocess.run([sys.executable, "-B", "-c", script], cwd=work,
                                    env=env, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0)
            self.assertEqual(marker.read_bytes(), b"synthetic")
            self.assertFalse((Path(work) / "new").exists())
            self.assertFalse(result.stdout or result.stderr)
