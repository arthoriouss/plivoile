"""Local reviewed workbook pilot; no implicit approval or export."""
from dataclasses import dataclass, field
from io import BytesIO
import secrets
from zipfile import ZipFile

from .contracts import Detection, analysis_response
from .office_residual import residual_office
from .xlsx_extract import Cell, extract_xlsx, NS
from .xlsx_reversible import CellEdit, RestoreSnapshot, digest, pseudonymize_inline_cells
from .xlsx_shared import SharedEdit, parse_xml, pseudonymize_shared_strings


@dataclass(frozen=True)
class ReviewCell:
    cell: Cell = field(repr=False)
    candidates: tuple[Detection, ...]


@dataclass(frozen=True)
class Review:
    source_sha256: str
    cells: tuple[ReviewCell, ...] = field(repr=False)


def review_workbook(data, detector):
    inventory = extract_xlsx(data)
    if sum(len(cell.value) for cell in inventory.cells) > 100_000:
        raise ValueError("Workbook text budget exceeded.")
    cells = []
    total_hits = 0
    for cell in inventory.cells:
        if not cell.value.strip():
            continue
        hits = tuple(detector.detect(cell.value))
        analysis_response(cell.value, hits)
        if hits:
            cells.append(ReviewCell(cell, hits))
        total_hits += len(hits)
        if total_hits > 10_000:
            raise ValueError("Workbook candidate budget exceeded.")
    return Review(digest(data), tuple(cells))


def reviewed_copy(data, review, approved):
    """Select whole reviewed cells; shared entries require all references."""
    if digest(data) != review.source_sha256:
        raise ValueError("Stale workbook review.")
    if not approved or len(approved) != len(set(approved)):
        raise ValueError("Invalid selection.")
    inventory = extract_xlsx(data)
    allowed = {(r.cell.part, r.cell.address): r.cell for r in review.cells
               if r.cell.kind in {"s", "inlineStr"}}
    actual = {(cell.part, cell.address): cell for cell in inventory.cells
              if cell.kind in {"s", "inlineStr"}}
    inline = []
    shared = {}
    tokens = {}
    with ZipFile(BytesIO(data)) as archive:
        for location in approved:
            cell = allowed.get(location)
            if cell is None or actual.get(location) != cell:
                raise ValueError("Unsupported or stale selected cell.")
            if cell.value not in tokens:
                tokens[cell.value] = "PVL_" + secrets.token_hex(8).upper()
            token = tokens[cell.value]
            if cell.kind == "inlineStr":
                inline.append(CellEdit(cell.part, cell.address, cell.value, token))
            else:
                root = parse_xml(archive.read(cell.part))
                matches = [node for node in root.iter(NS + "c") if node.get("r") == cell.address]
                if len(matches) != 1:
                    raise ValueError("Invalid shared cell.")
                index = int(matches[0].findtext(NS + "v"))
                key = (index, cell.value, token)
                shared.setdefault(key, []).append(location)
    copy = data
    if shared:
        copy, _ = pseudonymize_shared_strings(copy, tuple(
            SharedEdit(index, expected, token, tuple(refs))
            for (index, expected, token), refs in shared.items()
        ))
    if inline:
        copy, _ = pseudonymize_inline_cells(copy, tuple(inline))
    values = tuple(sorted({r.cell.value[h.start:h.end] for r in review.cells
                           for h in r.candidates} | set(tokens)))
    report = residual_office(copy, values)
    return copy, RestoreSnapshot(data, digest(data), digest(copy)), report
