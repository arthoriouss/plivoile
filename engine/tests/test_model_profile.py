import unittest

from plivoile_engine.detection import FrenchRules
from plivoile_engine.model_profile import build_detector


class ModelProfileTests(unittest.TestCase):
    def test_rules_require_no_optional_dependencies(self):
        self.assertIsInstance(build_detector("rules", None), FrenchRules)

    def test_unknown_detector_fails(self):
        with self.assertRaises(ValueError):
            build_detector("unknown", None)
