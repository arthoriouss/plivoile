"""Experimental exact-token restoration of edited DOCX copies."""
from collections import Counter
from io import BytesIO
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from .docx_extract import extract_docx, W
from .docx_reversible import TextEdit, RestoreSnapshot, digest, pseudonymize_runs, replace_runs
from .ooxml_xml import serialize_part

MARKER = re.compile(r"(?<![A-Za-z0-9_])PVL_[A-Z0-9]{8,32}(?![A-Za-z0-9_])")


def token_inventory(data, mapping):
    inventory = extract_docx(data)
    counts = Counter()
    plans = {}
    for paragraph in inventory.paragraphs:
        matches = list(MARKER.finditer(paragraph.text))
        if paragraph.text.count("PVL_") != len(matches):
            raise ValueError("Malformed pseudonym marker.")
        for match in matches:
            token = match.group()
            if token not in mapping:
                raise ValueError("Unknown pseudonym marker.")
            counts[(paragraph.part, token)] += 1
            plans.setdefault((paragraph.part, paragraph.index), []).append(
                TextEdit(paragraph.part, paragraph.index, match.start(), match.end(),
                         token, mapping[token]))
    return counts, plans


def restore_edited_copy(base_copy: bytes, edited_copy: bytes,
                        snapshot: RestoreSnapshot, original_edits: tuple[TextEdit, ...]) -> bytes:
    """Preserve edits around exact known tokens; reject ambiguous token changes."""
    if digest(base_copy) != snapshot.copy_sha256 or digest(snapshot.original) != snapshot.original_sha256:
        raise ValueError("Original or baseline copy changed.")
    # Verify the mapping against the original and the exact baseline bytes.
    rebuilt, _ = pseudonymize_runs(snapshot.original, original_edits)
    if digest(rebuilt) != snapshot.copy_sha256:
        raise ValueError("Original edit plan does not match the baseline.")
    mapping = {}
    for edit in original_edits:
        if edit.replacement in mapping and mapping[edit.replacement] != edit.expected:
            raise ValueError("Ambiguous pseudonym mapping.")
        mapping[edit.replacement] = edit.expected
    expected_counts, _ = token_inventory(base_copy, mapping)
    actual_counts, plans = token_inventory(edited_copy, mapping)
    if not expected_counts or actual_counts != expected_counts:
        raise ValueError("Missing, duplicated or moved pseudonym markers.")
    output = BytesIO()
    with ZipFile(BytesIO(edited_copy)) as source, ZipFile(output, "w") as target:
        for info in source.infolist():
            raw = source.read(info.filename)
            selected = [(index, edits) for (part, index), edits in plans.items()
                        if part == info.filename]
            if selected:
                root = ET.fromstring(raw.decode("utf-8-sig"))
                paragraphs = list(root.iter(W + "p"))
                parents = {child: parent for parent in root.iter() for child in parent}
                for index, edits in selected:
                    node = paragraphs[index]
                    ancestor = parents.get(node)
                    while ancestor is not None:
                        if ancestor.tag in {W + "del", W + "ins", W + "moveFrom", W + "moveTo"}:
                            raise ValueError("Revision content is unsupported.")
                        ancestor = parents.get(ancestor)
                    replace_runs(node, edits)
                raw = serialize_part(root, raw)
            target.writestr(info, raw)
    restored = output.getvalue()
    remaining, _ = token_inventory(restored, mapping)
    if remaining:
        raise ValueError("Unrestored pseudonym marker.")
    return restored
