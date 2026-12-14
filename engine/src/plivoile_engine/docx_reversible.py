"""Narrow reversible DOCX pilot, explicit offsets in simple text runs."""
from dataclasses import dataclass, field
import hashlib
from io import BytesIO
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from .docx_extract import extract_docx, W, PART
from .contracts import analysis_response
from .ooxml_xml import serialize_part

TOKEN = re.compile(r"PVL_[A-Z0-9]{8,32}")


@dataclass(frozen=True)
class TextEdit:
    part: str
    paragraph: int
    start: int
    end: int
    expected: str = field(repr=False)
    replacement: str


@dataclass(frozen=True)
class RestoreSnapshot:
    original: bytes = field(repr=False)
    original_sha256: str
    copy_sha256: str


def digest(data):
    return hashlib.sha256(data).hexdigest()


def replace_runs(paragraph, edits):
    # Do not silently flatten fields, tabs, revisions, hyperlinks or drawing
    # content. Only direct text runs and their formatting are supported.
    nodes = []
    for child in paragraph:
        if child.tag == W + "pPr":
            continue
        if child.tag != W + "r":
            raise ValueError("Unsupported paragraph content.")
        for run_child in child:
            if run_child.tag == W + "rPr":
                continue
            if run_child.tag != W + "t" or len(run_child):
                raise ValueError("Unsupported run content.")
            nodes.append(run_child)
    values = [node.text or "" for node in nodes]
    text = "".join(values)
    analysis_response(text, [])
    ordered = sorted(edits, key=lambda e: (e.start, e.end))
    previous = 0
    for edit in ordered:
        if (type(edit.start) is not int or type(edit.end) is not int
                or not previous <= edit.start < edit.end <= len(text)
                or text[edit.start:edit.end] != edit.expected):
            raise ValueError("Invalid, overlapping or stale text edit.")
        previous = edit.end
    # Work from the end: earlier source offsets remain valid.
    for edit in reversed(ordered):
        cursor = 0
        inserted = False
        for index, value in enumerate(values):
            right = cursor + len(value)
            if cursor < edit.end and right > edit.start:
                left_cut = max(0, edit.start - cursor)
                right_cut = min(len(value), edit.end - cursor)
                insertion = "" if inserted else edit.replacement
                current = nodes[index].text or ""
                nodes[index].text = current[:left_cut] + insertion + current[right_cut:]
                nodes[index].set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
                inserted = True
            cursor = right
        if not inserted:
            raise ValueError("Text edit not applied.")


def pseudonymize_runs(data: bytes, edits: tuple[TextEdit, ...]):
    extract_docx(data)
    if not edits:
        raise ValueError("Empty edit plan.")
    for edit in edits:
        if (not PART.fullmatch(edit.part) or type(edit.paragraph) is not int
                or edit.paragraph < 0 or not edit.expected
                or not TOKEN.fullmatch(edit.replacement)
                or edit.expected == edit.replacement):
            raise ValueError("Unsupported text edit.")
    output = BytesIO()
    with ZipFile(BytesIO(data)) as source, ZipFile(output, "w") as target:
        names = set(source.namelist())
        if any(e.part not in names for e in edits):
            raise ValueError("Missing selected part.")
        for info in source.infolist():
            raw = source.read(info.filename)
            selected = [e for e in edits if e.part == info.filename]
            if selected:
                root = ET.fromstring(raw.decode("utf-8-sig"))
                paragraphs = list(root.iter(W + "p"))
                # Reject edits in paragraphs nested in deleted/revision content.
                parents = {child: parent for parent in root.iter() for child in parent}
                for index in sorted({e.paragraph for e in selected}):
                    if index >= len(paragraphs):
                        raise ValueError("Missing paragraph.")
                    node = paragraphs[index]
                    ancestor = parents.get(node)
                    while ancestor is not None:
                        if ancestor.tag in {W + "del", W + "ins", W + "moveFrom", W + "moveTo"}:
                            raise ValueError("Revision content is unsupported.")
                        ancestor = parents.get(ancestor)
                    replace_runs(node, [e for e in selected if e.paragraph == index])
                raw = serialize_part(root, raw)
            target.writestr(info, raw)
    copy = output.getvalue()
    extract_docx(copy)
    return copy, RestoreSnapshot(data, digest(data), digest(copy))


def restore_exact(copy: bytes, snapshot: RestoreSnapshot) -> bytes:
    if digest(copy) != snapshot.copy_sha256 or digest(snapshot.original) != snapshot.original_sha256:
        raise ValueError("Copy or restoration snapshot has changed.")
    return snapshot.original
