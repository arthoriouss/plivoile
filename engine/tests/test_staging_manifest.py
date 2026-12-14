from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from plivoile_engine.staging_manifest import write_manifest, verify_manifest


class StagingTests(unittest.TestCase):
    def test_modified_and_unexpected_assets_fail(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            asset = root / "synthetic.bin"
            asset.write_bytes(b"fixture")
            write_manifest(root)
            verify_manifest(root)
            asset.write_bytes(b"altered")
            with self.assertRaises(ValueError):
                verify_manifest(root)
            asset.write_bytes(b"fixture")
            (root / "extra.bin").write_bytes(b"extra")
            with self.assertRaises(ValueError):
                verify_manifest(root)
