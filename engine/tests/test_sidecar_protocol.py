import io
import json
import unittest

from plivoile_engine.sidecar import MAX_REQUEST_BYTES, handle_request, serve


class SidecarProtocolTests(unittest.TestCase):
    def test_utf16_offsets_and_no_source_in_response(self):
        text = "🧾 Mail : test@example.invalid"
        response = handle_request(json.dumps({
            "protocol_version": 1, "operation": "analyze", "text": text,
        }).encode())
        hit = response["detections"][0]
        self.assertEqual((hit["start"], hit["end"], hit["kind"]), (10, 30, "EMAIL"))
        self.assertNotIn("example.invalid", json.dumps(response))

    def test_malformed_requests_fail_closed(self):
        payloads = (
            b'{"protocol_version":true,"operation":"analyze","text":"x"}',
            b'{"protocol_version":1,"operation":"analyze","text":"\\ud800"}',
            b'{"protocol_version":1,"operation":"analyze","text":"x","text":"y"}',
            b'{"protocol_version":1,"operation":"read_file","text":"x"}',
            b'{"protocol_version":1,"operation":"analyze","text":"x","path":"secret"}',
            b'{"protocol_version":1,"operation":"analyze","text":NaN}',
            b'\xff', b'x' * (MAX_REQUEST_BYTES + 1),
        )
        for payload in payloads:
            with self.subTest(length=len(payload)):
                output = io.BytesIO()
                self.assertEqual(serve(io.BytesIO(payload), output), 1)
                self.assertEqual(output.getvalue(), b'{"error":"analysis_failed"}\n')

    def test_empty_text_is_valid_but_not_export_approval(self):
        result = handle_request(b'{"protocol_version":1,"operation":"analyze","text":""}')
        self.assertEqual(result["detections"], [])
        self.assertNotIn("approved", result)
