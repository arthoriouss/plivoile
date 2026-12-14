"""Conservative edited-workbook restoration, exact inline cells only."""
from io import BytesIO
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from .office_residual import residual_office
from .xlsx_extract import extract_xlsx, NS
from .xlsx_reversible import TOKEN, PART
from .xlsx_shared import parse_xml
from .xlsx_workspace import restore_workspace


def inventory(data):
    result = {}
    for cell in extract_xlsx(data).cells:
        key = (cell.part, cell.address, cell.kind)
        if key in result:
            raise ValueError("Ambiguous cell inventory.")
        result[key] = cell
    return result


def restore_edited_workspace(envelope, baseline, edited, password):
    # Existing AES-GCM format authenticates the exact baseline and original.
    original = restore_workspace(envelope, baseline, password)
    if edited == baseline:
        return original
    before, base, current = map(inventory, (original, baseline, edited))
    if before.keys() != base.keys() or residual_office(original, ("PVL_",))["matches_by_channel"]:
        raise ValueError("Unsupported baseline structure or marker collision.")
    plan = {}
    for key, cell in base.items():
        source = before[key]
        if source == cell:
            continue
        if (cell.kind != "inlineStr" or not TOKEN.fullmatch(cell.value)
                or not PART.fullmatch(cell.part) or not source.value
                or current.get(key) != cell):
            raise ValueError("Unsupported, moved or changed protected cell.")
        plan[(cell.part, cell.address)] = (cell.value, source.value)
    if not plan:
        raise ValueError("No restorable protected cells.")
    output = BytesIO()
    applied = set()
    with ZipFile(BytesIO(edited)) as archive, ZipFile(output, "w") as target:
        for info in archive.infolist():
            raw = archive.read(info.filename)
            locations = {address: values for (part, address), values in plan.items()
                         if part == info.filename}
            if locations:
                root = parse_xml(raw)
                if root.tag != NS + "worksheet":
                    raise ValueError("Unsupported worksheet.")
                for cell in root.iter(NS + "c"):
                    address = cell.get("r")
                    if address not in locations:
                        continue
                    inline = cell.find(NS + "is")
                    token, value = locations[address]
                    key = (info.filename, address)
                    if (key in applied or cell.get("t") != "inlineStr"
                            or cell.find(NS + "f") is not None
                            or inline is None or len(inline) != 1
                            or inline[0].tag != NS + "t" or len(inline[0])
                            or inline[0].text != token):
                        raise ValueError("Unsupported protected cell structure.")
                    inline[0].text = value
                    inline[0].set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
                    applied.add(key)
                raw = ET.tostring(root, encoding="utf-8", xml_declaration=True)
            target.writestr(info, raw)
    restored = output.getvalue()
    if applied != set(plan):
        raise ValueError("Missing protected cell.")
    extract_xlsx(restored)
    report = residual_office(restored, ("PVL_",))
    if report["matches_by_channel"] or report["opaque_parts"]:
        raise ValueError("Residual marker or opaque package part.")
    return restored
