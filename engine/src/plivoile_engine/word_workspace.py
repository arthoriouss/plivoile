"""Experimental authenticated Word restoration bundle; separate from W1."""
from base64 import b64decode, b64encode
from dataclasses import asdict
import hashlib
import json
import secrets

from .docx_reversible import TextEdit, RestoreSnapshot, digest, pseudonymize_runs, restore_exact
from .docx_edited_restore import restore_edited_copy
from .office_residual import residual_office

HEADER = b"PLIVOILEWORD1"
MAX_DOCUMENT = 5 * 1024 * 1024
MAX_BUNDLE = 12 * 1024 * 1024
MAX_EDITS = 500


def key(password, salt):
    if not isinstance(password, str) or not 12 <= len(password) <= 1024:
        raise ValueError("Invalid workspace password.")
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 600_000, 32)


def create_workspace(original, edits, password):
    if not 0 < len(original) <= MAX_DOCUMENT or not 0 < len(edits) <= MAX_EDITS:
        raise ValueError("Unsupported workspace input.")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    copy, snapshot = pseudonymize_runs(original, tuple(edits))
    if len(copy) > MAX_DOCUMENT:
        raise ValueError("Copy exceeds workspace limit.")
    report = residual_office(copy, tuple(sorted({edit.expected for edit in edits})))
    clear = json.dumps({
        "version": 1,
        "original": b64encode(snapshot.original).decode("ascii"),
        "original_sha256": snapshot.original_sha256,
        "copy_sha256": snapshot.copy_sha256,
        "edits": [asdict(edit) for edit in edits],
    }, ensure_ascii=True, separators=(",", ":"), allow_nan=False).encode("ascii")
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(12)
    envelope = HEADER + salt + nonce + AESGCM(key(password, salt)).encrypt(nonce, clear, HEADER)
    if len(envelope) > MAX_BUNDLE:
        raise ValueError("Workspace bundle exceeds limit.")
    return copy, envelope, report


def restore_workspace(envelope, baseline, edited, password):
    """Authenticate original, exact baseline and edit mapping before restoration."""
    if (not envelope.startswith(HEADER) or len(envelope) > MAX_BUNDLE
            or len(envelope) <= len(HEADER) + 44
            or not 0 < len(baseline) <= MAX_DOCUMENT
            or not 0 < len(edited) <= MAX_DOCUMENT):
        raise ValueError("Invalid Word workspace.")
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    offset = len(HEADER)
    salt = envelope[offset:offset + 16]
    nonce = envelope[offset + 16:offset + 28]
    try:
        clear = AESGCM(key(password, salt)).decrypt(nonce, envelope[offset + 28:], HEADER)
        bundle = json.loads(clear)
        if set(bundle) != {"version", "original", "original_sha256", "copy_sha256", "edits"}:
            raise ValueError()
        if type(bundle["version"]) is not int or bundle["version"] != 1:
            raise ValueError()
        original = b64decode(bundle["original"], validate=True)
        if not 0 < len(original) <= MAX_DOCUMENT or not 0 < len(bundle["edits"]) <= MAX_EDITS:
            raise ValueError()
        if digest(original) != bundle["original_sha256"] or digest(baseline) != bundle["copy_sha256"]:
            raise ValueError()
        snapshot = RestoreSnapshot(original, bundle["original_sha256"], bundle["copy_sha256"])
        edits = tuple(TextEdit(**edit) for edit in bundle["edits"])
        if edited == baseline:
            return restore_exact(baseline, snapshot)
        return restore_edited_copy(baseline, edited, snapshot, edits)
    except Exception:
        raise ValueError("Word workspace authentication or restoration failed.") from None
