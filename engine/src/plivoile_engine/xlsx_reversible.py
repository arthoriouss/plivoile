"""Narrow reversible XLSX pilot: explicit inline-string cell edits only."""
from dataclasses import dataclass, field
import hashlib
from io import BytesIO
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from .xlsx_extract import extract_xlsx, NS
from .ooxml_xml import serialize_part

TOKEN = re.compile(r"PVL_[A-Z0-9]{8,32}")
PART = re.compile(r"xl/worksheets/sheet[1-9][0-9]*\.xml")
ADDRESS = re.compile(r"[A-Z]{1,3}[1-9][0-9]{0,6}")


@dataclass(frozen=True)
class CellEdit:
    part: str
    address: str
    expected: str = field(repr=False)
    replacement: str


@dataclass(frozen=True)
class RestoreSnapshot:
    original: bytes = field(repr=False)
    original_sha256: str
    copy_sha256: str


def digest(data):
    return hashlib.sha256(data).hexdigest()


def pseudonymize_inline_cells(data: bytes, edits: tuple[CellEdit, ...]):
    """Return a modified copy and an in-memory snapshot, never export approval."""
    extract_xlsx(data)  # Existing package bounds and structural checks.
    if not edits or len({(e.part, e.address) for e in edits}) != len(edits):
        raise ValueError("Empty or duplicate edit plan.")
    for edit in edits:
        if (not PART.fullmatch(edit.part) or not ADDRESS.fullmatch(edit.address)
                or not edit.expected or not TOKEN.fullmatch(edit.replacement)
                or edit.expected == edit.replacement):
            raise ValueError("Unsupported cell edit.")
    output = BytesIO()
    with ZipFile(BytesIO(data)) as source, ZipFile(output, "w") as target:
        names = set(source.namelist())
        if any(e.part not in names for e in edits):
            raise ValueError("Worksheet part not found.")
        for info in source.infolist():
            raw = source.read(info.filename)
            selected = [e for e in edits if e.part == info.filename]
            if selected:
                xml = raw.decode("utf-8-sig")
                if "\x00" in xml or re.search(r"<!\s*(?:DOCTYPE|ENTITY)", xml, re.I):
                    raise ValueError("Unsupported worksheet XML.")
                root = ET.fromstring(xml)
                if root.tag != NS + "worksheet":
                    raise ValueError("Unsupported worksheet root.")
                for edit in selected:
                    cells = [c for c in root.iter(NS + "c") if c.get("r") == edit.address]
                    if len(cells) != 1:
                        raise ValueError("Cell not uniquely located.")
                    cell = cells[0]
                    if cell.get("t") != "inlineStr" or cell.find(NS + "f") is not None:
                        raise ValueError("Only nonformula inline strings supported.")
                    inline = cell.find(NS + "is")
                    if inline is None or len(inline) != 1 or inline[0].tag != NS + "t":
                        raise ValueError("Rich or unsupported inline string.")
                    text = inline[0]
                    if (text.text or "") != edit.expected:
                        raise ValueError("Stale expected cell value.")
                    text.text = edit.replacement
                raw = serialize_part(root, raw)
            target.writestr(info, raw)
    copy = output.getvalue()
    extract_xlsx(copy)
    return copy, RestoreSnapshot(data, digest(data), digest(copy))


def restore_exact(copy: bytes, snapshot: RestoreSnapshot) -> bytes:
    if digest(copy) != snapshot.copy_sha256 or digest(snapshot.original) != snapshot.original_sha256:
        raise ValueError("Copy or restoration snapshot has changed.")
    return snapshot.original
