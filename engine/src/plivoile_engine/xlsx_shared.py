"""Explicit shared-string edits with all reference locations acknowledged."""
from dataclasses import dataclass, field
from io import BytesIO
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from .xlsx_extract import extract_xlsx, NS
from .xlsx_reversible import RestoreSnapshot, TOKEN, digest
from .ooxml_xml import serialize_part

SHARED = "xl/sharedStrings.xml"
WORKSHEET = re.compile(r"xl/worksheets/[^/]+\.xml")


@dataclass(frozen=True)
class SharedEdit:
    index: int
    expected: str = field(repr=False)
    replacement: str
    references: tuple[tuple[str, str], ...]


def parse_xml(raw):
    text = raw.decode("utf-8-sig")
    if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)", text, re.I):
        raise ValueError("Unsupported XML declaration.")
    return ET.fromstring(text)


def replace_rich_string(item, expected, replacement):
    nodes = []
    for child in item:
        if child.tag == NS + "t" and not len(child):
            nodes.append(child)
        elif child.tag == NS + "r":
            texts = [node for node in child if node.tag == NS + "t"]
            if (len(texts) != 1 or len(texts[0])
                    or any(node.tag not in {NS + "t", NS + "rPr"} for node in child)):
                raise ValueError("Unsupported rich string run.")
            nodes.extend(texts)
        else:
            raise ValueError("Unsupported shared string content.")
    if not nodes or "".join(node.text or "" for node in nodes) != expected:
        raise ValueError("Stale shared string.")
    nodes[0].text = replacement
    nodes[0].set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    for node in nodes[1:]:
        node.text = ""


def pseudonymize_shared_strings(data: bytes, edits: tuple[SharedEdit, ...]):
    extract_xlsx(data)
    if not edits or len({e.index for e in edits}) != len(edits):
        raise ValueError("Empty or duplicate edit plan.")
    for edit in edits:
        if (type(edit.index) is not int or edit.index < 0 or not edit.expected
                or edit.expected == edit.replacement or not TOKEN.fullmatch(edit.replacement)
                or not edit.references or len(set(edit.references)) != len(edit.references)):
            raise ValueError("Invalid shared string edit.")
    output = BytesIO()
    with ZipFile(BytesIO(data)) as source, ZipFile(output, "w") as target:
        root = parse_xml(source.read(SHARED))
        if root.tag != NS + "sst":
            raise ValueError("Invalid shared string table.")
        items = root.findall(NS + "si")
        references = {edit.index: set() for edit in edits}
        # Inventory every worksheet XML, including unlinked or hidden sheets.
        for name in source.namelist():
            if not WORKSHEET.fullmatch(name):
                continue
            sheet = parse_xml(source.read(name))
            seen = set()
            for cell in sheet.iter(NS + "c"):
                address = cell.get("r")
                if not address or address in seen:
                    raise ValueError("Invalid cell location.")
                seen.add(address)
                if cell.get("t") != "s":
                    continue
                value = cell.findtext(NS + "v", "")
                if not value.isascii() or not value.isdigit() or int(value) >= len(items):
                    raise ValueError("Invalid shared string reference.")
                index = int(value)
                if index in references:
                    if cell.find(NS + "f") is not None:
                        raise ValueError("Formula references selected shared string.")
                    references[index].add((name, address))
        for edit in edits:
            if edit.index >= len(items) or references[edit.index] != set(edit.references):
                raise ValueError("Shared reference plan is incomplete or stale.")
            replace_rich_string(items[edit.index], edit.expected, edit.replacement)
        for info in source.infolist():
            raw = source.read(info.filename)
            if info.filename == SHARED:
                raw = serialize_part(root, raw)
            target.writestr(info, raw)
    copy = output.getvalue()
    extract_xlsx(copy)
    return copy, RestoreSnapshot(data, digest(data), digest(copy))
