"""Experimental French PII token classifier; local CPU only."""

import hashlib
import math
import os
from pathlib import Path
import re

from .contracts import Detection, analysis_response

MODEL_ID = "Anonym-IA/V2-camembert-ner-pii-french"
MODEL_REVISION = "b39848ccac582505a33dc859084f49a27bcd1402"
WEIGHTS_SHA256 = "45c7b604c79c5fb18bbd0de3eb0c59f3cac5f37cbbab6333e3467bc6ca6f923b"
ASSETS = ("config.json", "model.safetensors", "tokenizer.json",
          "tokenizer_config.json", "special_tokens_map.json",
          "added_tokens.json", "sentencepiece.bpe.model")
WINDOW_TOKENS = 512
STRIDE = 64
NAME_PARTS = {"NOM_PERSONNE", "PRENOM_PERSONNE"}
ADDRESS_PARTS = {"NUMERO_VOIE", "NOM_VOIE", "CODE_POSTAL", "SECONDARYADDRESS"}
LABELS = {
    "NOM_PERSONNE": "PER", "PRENOM_PERSONNE": "PER",
    "NUMERO_VOIE": "ADR", "NOM_VOIE": "ADR", "CODE_POSTAL": "ADR",
    "SECONDARYADDRESS": "ADR", "VILLE": "LOC",
    "EMAIL": "EMAIL", "TELEPHONE": "TEL", "NUM_SECURITE_SOCIALE": "NIR",
    "IBAN": "IBAN", "NUM_DOSSIER": "REF", "NOM_SOCIETE": "ORG",
    "DOB": "DOB",
}
# Outside PPB's current policy; ordinary dates and amounts must not be
# interpreted as personal dates or private identifiers.
EXCLUDED = {
    "REF_CADASTRALE", "IP", "URL", "MAC", "USERAGENT", "USERNAME",
    "PASSWORD", "VEHICLEVIN", "VEHICLEVRM", "BITCOINADDRESS",
    "ETHEREUMADDRESS", "CREDITCARD", "ACCOUNTNUMBER", "CURRENCY",
    "GENDER", "AGE", "HEIGHT", "EYECOLOR", "JOBTITLE", "JOBAREA",
    "JOBTYPE", "STATE", "COUNTRY", "TIME", "DATE", "AMOUNT",
}


def verify_assets(directory: Path) -> None:
    if any(not (directory / name).is_file() for name in ASSETS):
        raise RuntimeError("Incomplete local CamemBERT checkpoint.")
    if any(directory.rglob("*.bin")) or any(directory.rglob("*.pt")):
        raise RuntimeError("Pickle-format weights are not permitted.")
    with (directory / "model.safetensors").open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != WEIGHTS_SHA256:
            raise RuntimeError("Unexpected CamemBERT weights digest.")


def convert_entities(text, raw):
    """Adapt component labels without inventing missing address or name spans."""
    analysis_response(text, [])
    parts = []
    for item in raw:
        label = item.get("entity_group")
        start, end = item.get("start"), item.get("end")
        if label not in LABELS and label not in EXCLUDED:
            raise ValueError("Unexpected CamemBERT entity label.")
        if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(text):
            raise ValueError("Invalid CamemBERT offsets.")
        score = float(item["score"])
        if not math.isfinite(score) or not 0 <= score <= 1:
            raise ValueError("Invalid CamemBERT model score.")
        # Token offsets may include leading whitespace.
        while start < end and text[start].isspace():
            start += 1
        while end > start and text[end - 1].isspace():
            end -= 1
        if start == end or label in EXCLUDED:
            continue
        parts.append((start, end, label, score))
    parts.sort(key=lambda p: (p[0], p[1], p[2]))
    hits = []
    index = 0
    while index < len(parts):
        start, end, label, score = parts[index]
        kind = LABELS[label]
        index += 1
        if label in NAME_PARTS and index < len(parts):
            left, right, other, confidence = parts[index]
            if (other in NAME_PARTS and label != other and end <= left
                    and re.fullmatch(r"[ \t\u00a0\u202f]+", text[end:left])):
                end, score = right, min(score, confidence)
                index += 1
        elif label in ADDRESS_PARTS:
            seen = {label}
            while index < len(parts):
                left, right, other, confidence = parts[index]
                if (other not in ADDRESS_PARTS | {"VILLE"} or other in seen
                        or end > left or not re.fullmatch(r"[ ,\t\u00a0\u202f]*", text[end:left])):
                    break
                seen.add(other)
                end, score = right, min(score, confidence)
                index += 1
        hits.append(Detection(start, end, kind, "camembert-pii-fr", score))
    analysis_response(text, hits)
    return sorted(hits, key=lambda hit: (hit.start, -hit.end, hit.kind))


class CamembertDetector:
    def __init__(self, directory: Path):
        if os.environ.get("HF_HUB_OFFLINE") != "1" or os.environ.get("TRANSFORMERS_OFFLINE") != "1":
            raise RuntimeError("Start a fresh process with offline flags.")
        directory = directory.resolve(strict=True)
        verify_assets(directory)
        from transformers import AutoModelForTokenClassification, AutoTokenizer, pipeline
        tokenizer = AutoTokenizer.from_pretrained(
            str(directory), local_files_only=True, trust_remote_code=False, use_fast=True)
        if not tokenizer.is_fast:
            raise RuntimeError("Fast tokenizer required for offsets and overflow.")
        tokenizer.model_max_length = WINDOW_TOKENS
        model = AutoModelForTokenClassification.from_pretrained(
            str(directory), local_files_only=True, trust_remote_code=False, use_safetensors=True)
        model.to("cpu")
        model.eval()
        labels = {v[2:] for v in model.config.id2label.values() if v != "O"}
        if labels != set(LABELS) | EXCLUDED:
            raise RuntimeError("Unexpected CamemBERT label inventory.")
        self._pipeline = pipeline("token-classification", model=model, tokenizer=tokenizer,
                                  device=-1, aggregation_strategy="simple", stride=STRIDE)

    def detect(self, text: str) -> list[Detection]:
        analysis_response(text, [])
        if not text.strip():
            return []
        return convert_entities(text, self._pipeline(text))
