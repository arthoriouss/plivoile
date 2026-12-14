"""Read-only Word paragraph inventory. Not a complete document sanitizer."""
from dataclasses import dataclass
from io import BytesIO
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MAX_BYTES = 5 * 1024 * 1024
MAX_EXPANDED = 32 * 1024 * 1024
MAX_PARTS = 512
MAX_PARAGRAPHS = 100_000
PART = re.compile(r"word/(?:document|header[0-9]+|footer[0-9]+|footnotes|endnotes|comments)\.xml")


@dataclass(frozen=True)
class Paragraph:
    part: str
    index: int
    text: str


@dataclass(frozen=True)
class WordInventory:
    paragraphs: tuple[Paragraph, ...]
    uninspected_parts: tuple[str, ...]


def extract_docx(data: bytes) -> WordInventory:
    if len(data) > MAX_BYTES:
        raise ValueError("Document exceeds input limit.")
    with ZipFile(BytesIO(data)) as archive:
        infos = archive.infolist()
        names = {i.filename for i in infos}
        if (len(infos) > MAX_PARTS or len(names) != len(infos)
                or sum(i.file_size for i in infos) > MAX_EXPANDED
                or any(i.flag_bits & 1 or i.filename.startswith("/")
                       or "\\" in i.filename or ".." in i.filename.split("/")
                       for i in infos)
                or "word/document.xml" not in names):
            raise ValueError("Unsupported document package.")
        inspected = set()
        paragraphs = []
        for name in sorted(names):
            if not PART.fullmatch(name):
                continue
            xml = archive.read(name).decode("utf-8-sig")
            if "\x00" in xml or re.search(r"<!\s*(?:DOCTYPE|ENTITY)", xml, re.I):
                raise ValueError("Unsupported XML declaration.")
            root = ET.fromstring(xml)
            inspected.add(name)

            def paragraph_text(node):
                # Nested text boxes have their own paragraph; avoid duplicates.
                chunks = []
                for child in node:
                    if child.tag == W + "p":
                        continue
                    if child.tag in {W + "t", W + "delText", W + "instrText"}:
                        chunks.append(child.text or "")
                    elif child.tag == W + "tab":
                        chunks.append("\t")
                    elif child.tag in {W + "br", W + "cr"}:
                        chunks.append("\n")
                    else:
                        chunks.append(paragraph_text(child))
                return "".join(chunks)

            for index, node in enumerate(root.iter(W + "p")):
                paragraphs.append(Paragraph(name, index, paragraph_text(node)))
                if len(paragraphs) > MAX_PARAGRAPHS:
                    raise ValueError("Paragraph inventory exceeds limit.")
        return WordInventory(tuple(paragraphs), tuple(sorted(names - inspected)))
