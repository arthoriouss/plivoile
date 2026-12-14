"""Authenticated exact workbook restoration pilot; separate envelope format."""
from base64 import b64decode, b64encode
import hashlib
import json
import secrets

from .xlsx_extract import extract_xlsx
from .xlsx_review import reviewed_copy
from .xlsx_reversible import RestoreSnapshot, digest, restore_exact

HEADER = b"PLIVOILEXLSX1"
MAX_DOCUMENT = 5 * 1024 * 1024
MAX_BUNDLE = 12 * 1024 * 1024


def key(password, salt):
    if not isinstance(password, str) or not 12 <= len(password) <= 1024:
        raise ValueError("Invalid workspace password.")
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 600_000, 32)


def create_workspace(original, review, approved, password):
    if not 0 < len(original) <= MAX_DOCUMENT or not 0 < len(approved) <= 500:
        raise ValueError("Unsupported workbook workspace input.")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
    secret = key(password, salt)
    copy, snapshot, report = reviewed_copy(original, review, approved)
    if not 0 < len(copy) <= MAX_DOCUMENT:
        raise ValueError("Workbook copy exceeds limit.")
    clear = json.dumps({
        "version": 1,
        "original": b64encode(snapshot.original).decode("ascii"),
        "original_sha256": snapshot.original_sha256,
        "copy_sha256": snapshot.copy_sha256,
    }, ensure_ascii=True, separators=(",", ":"), allow_nan=False).encode("ascii")
    envelope = HEADER + salt + nonce + AESGCM(secret).encrypt(nonce, clear, HEADER)
    if len(envelope) > MAX_BUNDLE:
        raise ValueError("Workbook workspace exceeds limit.")
    return copy, envelope, report


def restore_workspace(envelope, copy, password):
    offset = len(HEADER)
    if (not envelope.startswith(HEADER) or not offset + 44 < len(envelope) <= MAX_BUNDLE
            or not 0 < len(copy) <= MAX_DOCUMENT):
        raise ValueError("Invalid workbook workspace.")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    salt = envelope[offset:offset + 16]
    nonce = envelope[offset + 16:offset + 28]
    try:
        bundle = json.loads(AESGCM(key(password, salt)).decrypt(
            nonce, envelope[offset + 28:], HEADER))
        if (set(bundle) != {"version", "original", "original_sha256", "copy_sha256"}
                or type(bundle["version"]) is not int or bundle["version"] != 1):
            raise ValueError()
        original = b64decode(bundle["original"], validate=True)
        if not 0 < len(original) <= MAX_DOCUMENT:
            raise ValueError()
        if digest(original) != bundle["original_sha256"] or digest(copy) != bundle["copy_sha256"]:
            raise ValueError()
        extract_xlsx(original)
        extract_xlsx(copy)
        return restore_exact(copy, RestoreSnapshot(
            original, bundle["original_sha256"], bundle["copy_sha256"]))
    except Exception:
        raise ValueError("Workbook workspace authentication or restoration failed.") from None
