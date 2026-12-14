"""Experimental bounded newline-delimited local IPC, sequential requests only."""
import json
import sys

from .detection import FrenchRules
from .sidecar import MAX_REQUEST_BYTES, MAX_RESPONSE_BYTES, handle_request

MAX_REQUESTS = 128
ERROR = b'{"error":"analysis_failed"}\n'


def serve_frames(stdin, stdout, detector=None):
    """Reuse a single detector; terminate on malformed or oversized frames."""
    detector = FrenchRules() if detector is None else detector
    for _ in range(MAX_REQUESTS):
        try:
            frame = stdin.readline(MAX_REQUEST_BYTES + 2)
            if not frame:
                return 0
            if len(frame) > MAX_REQUEST_BYTES + 1 or not frame.endswith(b"\n"):
                raise ValueError("Invalid request frame.")
            result = handle_request(frame[:-1], detector)
            response = json.dumps(result, ensure_ascii=True, separators=(",", ":"),
                                  allow_nan=False).encode("ascii") + b"\n"
            if len(response) > MAX_RESPONSE_BYTES:
                raise ValueError("Response too large.")
        except Exception:
            stdout.write(ERROR)
            stdout.flush()
            return 1
        stdout.write(response)
        stdout.flush()
    # Host must recycle the worker after the advertised request budget.
    return 0


def main():
    return serve_frames(sys.stdin.buffer, sys.stdout.buffer)
