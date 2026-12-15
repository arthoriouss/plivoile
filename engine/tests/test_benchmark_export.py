import json
import unittest
from pathlib import Path

from plivoile_engine.benchmark_export import export

EXPORTED = Path(__file__).resolve().parents[2] / "src" / "bench" / "corpus.json"


class BenchmarkExportTest(unittest.TestCase):
    def test_desktop_copy_matches_the_corpora(self):
        # The desktop benchmark reads a committed copy: regenerate it with
        # `python -m plivoile_engine.benchmark_export` after a corpus change.
        self.assertEqual(json.loads(EXPORTED.read_text(encoding="utf-8")), export())

    def test_cases_are_unique_and_labelled(self):
        cases = export()
        keys = {(c["corpus"], c["suite"], c["id"]) for c in cases}
        self.assertEqual(len(keys), len(cases))
        self.assertTrue(all(c["split"] in {"dev", "holdout"} for c in cases))


if __name__ == "__main__":
    unittest.main()
