import io
import json
import unittest

from plivoile_engine.persistent_sidecar import ERROR, MAX_REQUESTS, serve_frames
from plivoile_engine.sidecar import MAX_REQUEST_BYTES


def request(text):
    return json.dumps({"protocol_version": 1, "operation": "analyze",
                       "text": text}).encode("ascii") + b"\n"


class PersistentSidecarTests(unittest.TestCase):
    def test_multiple_requests_reuse_detector_without_source_echo(self):
        class Counting:
            def __init__(self):
                self.calls = 0

            def detect(self, text):
                self.calls += 1
                return []

        detector = Counting()
        output = io.BytesIO()
        status = serve_frames(io.BytesIO(request("one") + request("two")), output, detector)
        self.assertEqual(status, 0)
        self.assertEqual(detector.calls, 2)
        self.assertEqual(len(output.getvalue().splitlines()), 2)
        self.assertNotIn(b"one", output.getvalue())

    def test_bad_frame_stops_worker(self):
        for bad in (b"{}", b'{"operation":"open"}\n', b"x" * (MAX_REQUEST_BYTES + 2)):
            output = io.BytesIO()
            status = serve_frames(io.BytesIO(bad + request("later")), output)
            self.assertEqual(status, 1)
            self.assertEqual(output.getvalue(), ERROR)

    def test_request_budget(self):
        output = io.BytesIO()
        self.assertEqual(serve_frames(io.BytesIO(request("") * (MAX_REQUESTS + 1)), output), 0)
        self.assertEqual(len(output.getvalue().splitlines()), MAX_REQUESTS)
