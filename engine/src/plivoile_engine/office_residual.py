"""Bounded known-value diagnostics across Office package XML and binary parts."""
from collections import Counter
from io import BytesIO
import re
import unicodedata
from xml.etree import ElementTree as ET
from zipfile import ZipFile

MAX_BYTES = 5 * 1024 * 1024
MAX_EXPANDED = 32 * 1024 * 1024
MAX_PARTS = 512
MAX_VALUES = 500
MAX_VALUE_CHARS = 2048


def normalized(value):
    return " ".join(unicodedata.normalize("NFC", value).casefold().split())


def residual_office(data: bytes, values: tuple[str, ...]) -> dict:
    if len(data) > MAX_BYTES or not 0 < len(values) <= MAX_VALUES:
        raise ValueError("Unsupported diagnostic input.")
    if any(not isinstance(v, str) or not normalized(v) or len(v) > MAX_VALUE_CHARS
           for v in values):
        raise ValueError("Invalid residual search value.")
    needles = tuple(sorted({normalized(v) for v in values}))
    # Validate encodings before parsing. Original values are never returned.
    encoded = [(v.encode("utf-8"), v.encode("utf-16-le"), v.encode("utf-16-be"))
               for v in values]
    counts = Counter()
    opaque = 0
    inspected = 0
    with ZipFile(BytesIO(data)) as archive:
        infos = archive.infolist()
        if (len(infos) > MAX_PARTS or len({i.filename for i in infos}) != len(infos)
                or sum(i.file_size for i in infos) > MAX_EXPANDED
                or any(i.flag_bits & 1 or i.filename.startswith("/")
                       or "\\" in i.filename or ".." in i.filename.split("/")
                       for i in infos)):
            raise ValueError("Unsupported Office package.")
        for info in infos:
            raw = archive.read(info.filename)
            inspected += 1
            if any(needle in normalized(info.filename) for needle in needles):
                counts["package-name"] += 1
            raw_matches = sum(any(encoding in raw for encoding in variants)
                              for variants in encoded)
            if raw_matches:
                counts["literal-bytes"] += raw_matches
            if not info.filename.lower().endswith((".xml", ".rels")):
                opaque += 1
                continue
            xml = raw.decode("utf-8-sig")
            if "\x00" in xml or re.search(r"<!\s*(?:DOCTYPE|ENTITY)", xml, re.I):
                raise ValueError("Unsupported XML declaration.")
            root = ET.fromstring(xml)
            # Joined text detects source values split across formatting runs.
            # Both joined and space-separated forms are diagnostic, not layout.
            chunks = list(root.itertext())
            channels = {
                "xml-joined-text": normalized("".join(chunks)),
                "xml-spaced-text": normalized(" ".join(chunks)),
                "xml-attributes": normalized(" ".join(
                    value for node in root.iter() for value in node.attrib.values())),
            }
            for channel, haystack in channels.items():
                counts[channel] += sum(needle in haystack for needle in needles)
    return {
        "matches_by_channel": {key: count for key, count in sorted(counts.items()) if count},
        "parts_scanned": inspected,
        "opaque_parts": opaque,
        "requires_review": True,
        "complete_inspection": False,
    }
