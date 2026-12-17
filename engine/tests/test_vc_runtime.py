from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

from plivoile_engine.vc_runtime import bundle, imports, missing


def pe(*names):
    """Smallest PE32+ image with one section holding an import table."""
    header = bytearray(0x200)
    header[:2] = b"MZ"
    struct.pack_into("<I", header, 0x3C, 0x40)
    header[0x40:0x44] = b"PE\0\0"
    struct.pack_into("<HH12xH", header, 0x44, 0x8664, 1, 240)
    optional = 0x58
    struct.pack_into("<H", header, optional, 0x20B)
    struct.pack_into("<II", header, optional + 112 + 8, 0x1000, 20 * (len(names) + 1))
    struct.pack_into("<8sIIII", header, optional + 240, b".idata", 0x200, 0x1000, 0x200, 0x200)
    section = bytearray(0x200)
    at = 20 * (len(names) + 1)
    for i, name in enumerate(names):
        struct.pack_into("<5I", section, 20 * i, 0, 0, 0, 0x1000 + at, 0)
        section[at:at + len(name)] = name.encode()
        at += len(name) + 1
    return bytes(header + section)


class VcRuntimeTests(unittest.TestCase):
    def test_reads_import_names(self):
        self.assertEqual(imports(pe("KERNEL32.dll", "MSVCP140.dll")),
                         ["kernel32.dll", "msvcp140.dll"])
        self.assertEqual(imports(b"not a PE file"), [])

    def test_bundles_missing_runtime_next_to_python(self):
        with TemporaryDirectory() as tmp:
            root, system = Path(tmp, "stage"), Path(tmp, "system")
            runtime = root / "runtime"
            runtime.mkdir(parents=True)
            system.mkdir()
            (runtime / "vcruntime140.dll").write_bytes(pe("kernel32.dll"))
            (root / "native.pyd").write_bytes(
                pe("kernel32.dll", "vcruntime140.dll", "msvcp140.dll", "python312.dll"))
            self.assertEqual(missing(root), ["msvcp140.dll"])
            (system / "msvcp140.dll").write_bytes(pe("kernel32.dll"))
            bundle(root, runtime, system)
            self.assertTrue((runtime / "msvcp140.dll").is_file())
            self.assertEqual(missing(root), [])

    def test_fails_when_build_machine_lacks_runtime(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp, "stage")
            (root / "runtime").mkdir(parents=True)
            (root / "native.pyd").write_bytes(pe("msvcp140_1.dll"))
            with self.assertRaises(RuntimeError):
                bundle(root, root / "runtime", Path(tmp))
            self.assertFalse((root / "runtime" / "msvcp140_1.dll").exists())


if __name__ == "__main__":
    unittest.main()
