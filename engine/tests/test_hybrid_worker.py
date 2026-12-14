import io
import json
import unittest

from plivoile_engine.contracts import Detection
from plivoile_engine.detection import CombinedDetector, FrenchRules
from plivoile_engine.hybrid_worker import run
from plivoile_engine.persistent_sidecar import ERROR


def request(text):
    return json.dumps({"protocol_version": 1, "operation": "analyze",
                       "text": text}).encode("ascii") + b"\n"


class HybridWorkerTests(unittest.TestCase):
    def test_one_initialization_and_all_source_candidates(self):
        loads = []
        class Extra:
            def detect(self, text):
                return [Detection(0, 4, "PER", "gliner-multi-v21", 0.8)]
        def factory():
            loads.append(1)
            return CombinedDetector((FrenchRules(), Extra()))
        output = io.BytesIO()
        text = "Test test@example.invalid"
        self.assertEqual(run(io.BytesIO(request(text) * 2), output, factory), 0)
        self.assertEqual(loads, [1])
        responses = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(responses[0], responses[1])
        self.assertEqual({h["detector"] for h in responses[0]["detections"]},
                         {"fr-rules", "gliner-multi-v21"})
        self.assertNotIn(b"example.invalid", output.getvalue())

    def test_initialization_failure_is_not_empty_success(self):
        def factory():
            raise RuntimeError("Unavailable.")
        output = io.BytesIO()
        self.assertEqual(run(io.BytesIO(request("test")), output, factory), 1)
        self.assertEqual(output.getvalue(), ERROR)
