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


class RuntimePackageTests(unittest.TestCase):
    def test_build_only_packages_are_refused(self):
        from plivoile_engine.staging_manifest import check_runtime_packages

        with TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site / "onnxruntime").mkdir()
            (site / "tokenizers").mkdir()
            check_runtime_packages(site)
            (site / "torch").mkdir()
            with self.assertRaisesRegex(RuntimeError, "torch"):
                check_runtime_packages(site)

    def test_unused_nlp_packages_are_refused(self):
        from plivoile_engine.staging_manifest import check_runtime_packages

        for name in ("spacy", "presidio_analyzer", "fr_core_news_md", "phonenumbers"):
            with TemporaryDirectory() as tmp:
                site = Path(tmp)
                (site / "onnxruntime").mkdir()
                (site / name).mkdir()
                with self.assertRaisesRegex(RuntimeError, name):
                    check_runtime_packages(site)
