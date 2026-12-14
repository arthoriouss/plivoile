"""Read-only XLSX inventory, not an export or a completeness claim."""
from dataclasses import dataclass
from io import BytesIO
import posixpath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

MAX_BYTES = 5 * 1024 * 1024
MAX_EXPANDED = 32 * 1024 * 1024
MAX_PARTS = 512
MAX_CELLS = 100_000
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PKG = "{http://schemas.openxmlformats.org/package/2006/relationships}"


@dataclass(frozen=True)
class Cell:
    sheet: str
    address: str
    value: str
    kind: str
    sheet_state: str
    part: str = ""


@dataclass(frozen=True)
class WorkbookInventory:
    cells: tuple[Cell, ...]
    sheets: tuple[tuple[str, str], ...]
    uninspected_parts: tuple[str, ...]


def extract_xlsx(data: bytes) -> WorkbookInventory:
    if len(data) > MAX_BYTES:
        raise ValueError("Workbook exceeds input limit.")
    with ZipFile(BytesIO(data)) as archive:
        infos = archive.infolist()
        names = {i.filename for i in infos}
        if (len(infos) > MAX_PARTS or len(names) != len(infos)
                or sum(i.file_size for i in infos) > MAX_EXPANDED
                or any(i.flag_bits & 1 or i.filename.startswith("/")
                       or "\\" in i.filename or ".." in i.filename.split("/")
                       for i in infos)):
            raise ValueError("Unsupported workbook package.")
        inspected = set()

        def read_xml(name):
            raw = archive.read(name)
            # Accept UTF-8 OOXML only; reject DTDs/entities before parsing.
            text = raw.decode("utf-8-sig")
            if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)", text, re.I):
                raise ValueError("Unsupported XML declaration.")
            inspected.add(name)
            return ET.fromstring(text)

        def rich_text(node):
            return "".join(t.text or "" for t in node.iter(NS + "t"))

        workbook = read_xml("xl/workbook.xml")
        relationships = read_xml("xl/_rels/workbook.xml.rels")
        targets = {}
        for rel in relationships.findall(PKG + "Relationship"):
            if not rel.get("Type", "").endswith("/worksheet"):
                continue
            target = rel.get("Target", "")
            if rel.get("TargetMode") == "External" or "\\" in target or ".." in target.split("/"):
                raise ValueError("Unsupported worksheet relationship.")
            path = posixpath.normpath(target.lstrip("/") if target.startswith("/") else "xl/" + target)
            if not path.startswith("xl/worksheets/"):
                raise ValueError("Unsupported worksheet path.")
            key = rel.attrib["Id"]
            if key in targets:
                raise ValueError("Duplicate worksheet relationship.")
            targets[key] = path

        strings = []
        if "xl/sharedStrings.xml" in names:
            strings = [rich_text(si) for si in read_xml("xl/sharedStrings.xml").findall(NS + "si")]
        cells = []
        sheets = []
        for sheet in workbook.findall(NS + "sheets/" + NS + "sheet"):
            name = sheet.attrib["name"]
            state = sheet.get("state", "visible")
            if state not in {"visible", "hidden", "veryHidden"} or any(s[0] == name for s in sheets):
                raise ValueError("Invalid sheet metadata.")
            sheets.append((name, state))
            part = targets[sheet.attrib[REL + "id"]]
            root = read_xml(part)
            seen = set()
            for cell in root.iter(NS + "c"):
                address = cell.attrib["r"]
                if not re.fullmatch(r"[A-Z]{1,3}[1-9][0-9]{0,6}", address) or address in seen:
                    raise ValueError("Invalid cell reference.")
                seen.add(address)
                kind = cell.get("t", "n")
                value = cell.findtext(NS + "v")
                formula = cell.find(NS + "f")
                if formula is not None:
                    cells.append(Cell(name, address, formula.text or "", "formula", state, part))
                if kind == "s" and value is not None:
                    if not value.isascii() or not value.isdigit() or int(value) >= len(strings):
                        raise ValueError("Invalid shared string index.")
                    value = strings[int(value)]
                elif kind == "inlineStr":
                    inline = cell.find(NS + "is")
                    value = rich_text(inline) if inline is not None else ""
                if value is not None:
                    cells.append(Cell(name, address, value, kind, state, part))
                if len(cells) > MAX_CELLS:
                    raise ValueError("Cell inventory exceeds limit.")
        return WorkbookInventory(tuple(cells), tuple(sheets), tuple(sorted(names - inspected)))
