"""One-shot experimental IPC: bounded JSON over stdin/stdout, rules only."""

import json
import sys

from . import PROTOCOL_VERSION
from .contracts import analysis_response
from .detection import FrenchRules

MAX_REQUEST_BYTES = 1_048_576
MAX_RESPONSE_BYTES = 1_048_576
MAX_TEXT_CHARS = 100_000
MAX_DETECTIONS = 10_000


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key.")
        result[key] = value
    return result


def _reject_constant(_):
    raise ValueError("Non-finite JSON constant.")


def handle_request(payload: bytes, detector=None) -> dict:
    if len(payload) > MAX_REQUEST_BYTES:
        raise ValueError("Request too large.")
    request = json.loads(payload.decode("utf-8"), object_pairs_hook=_unique_object,
                         parse_constant=_reject_constant)
    if type(request) is not dict or set(request) != {"protocol_version", "operation", "text"}:
        raise ValueError("Invalid request shape.")
    if type(request["protocol_version"]) is not int or request["protocol_version"] != PROTOCOL_VERSION:
        raise ValueError("Unsupported protocol.")
    if request["operation"] != "analyze" or type(request["text"]) is not str:
        raise ValueError("Invalid operation.")
    text = request["text"]
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError("Text too large.")
    analysis_response(text, [])
    detector = FrenchRules() if detector is None else detector
    hits = detector.detect(text)
    if len(hits) > MAX_DETECTIONS:
        raise ValueError("Too many candidates.")
    return analysis_response(text, hits)


def serve(stdin, stdout) -> int:
    try:
        payload = stdin.read(MAX_REQUEST_BYTES + 1)
        result = handle_request(payload)
        encoded = json.dumps(result, ensure_ascii=True, separators=(",", ":"), allow_nan=False).encode("ascii")
        if len(encoded) + 1 > MAX_RESPONSE_BYTES:
            raise ValueError("Response too large.")
    except Exception:
        # Fixed error; never echo source text, paths, or exception messages.
        stdout.write(b'{"error":"analysis_failed"}\n')
        stdout.flush()
        return 1
    stdout.write(encoded + b"\n")
    stdout.flush()
    return 0


def main():
    return serve(sys.stdin.buffer, sys.stdout.buffer)
