"""Conservative edited-workbook restoration, exact string cells only.

A protected cell may come back as an inline string or as a shared string:
Excel and most writers store text in xl/sharedStrings.xml when they save.
Every location must still hold its exact marker, and a shared item is only
rewritten when no other cell refers to it.
"""
from io import BytesIO
from zipfile import ZipFile

from .office_residual import residual_office
from .ooxml_xml import serialize_part
from .xlsx_extract import extract_xlsx, NS
from .xlsx_reversible import TOKEN, PART
from .xlsx_shared import SHARED, WORKSHEET, parse_xml, replace_rich_string
from .xlsx_workspace import restore_workspace

STRING_KINDS = {"s", "inlineStr"}
SPACE = "{http://www.w3.org/XML/1998/namespace}space"


def inventory(data):
    result = {}
    for cell in extract_xlsx(data).cells:
        key = (cell.part, cell.address, cell.kind)
        if key in result:
            raise ValueError("Ambiguous cell inventory.")
        result[key] = cell
    return result


def located(data):
    """(part, address) -> every inventory entry there, formulas included."""
    result = {}
    for cell in extract_xlsx(data).cells:
        result.setdefault((cell.part, cell.address), []).append(cell)
    return result


def restore_inline(raw, addresses, mapping):
    root = parse_xml(raw)
    if root.tag != NS + "worksheet":
        raise ValueError("Unsupported worksheet.")
    applied = set()
    for cell in root.iter(NS + "c"):
        address = cell.get("r")
        if address not in addresses:
            continue
        inline = cell.find(NS + "is")
        token = addresses[address]
        if (address in applied or cell.get("t") != "inlineStr"
                or cell.find(NS + "f") is not None
                or inline is None or len(inline) != 1
                or inline[0].tag != NS + "t" or len(inline[0])
                or inline[0].text != token):
            raise ValueError("Unsupported protected cell structure.")
        inline[0].text = mapping[token]
        inline[0].set(SPACE, "preserve")
        applied.add(address)
    if applied != set(addresses):
        raise ValueError("Missing protected cell.")
    return serialize_part(root, raw)


def restore_shared(raws, locations, mapping):
    """Rewrite shared items whose every reference is a protected location."""
    if SHARED not in raws:
        raise ValueError("Missing shared string table.")
    table = parse_xml(raws[SHARED])
    if table.tag != NS + "sst":
        raise ValueError("Invalid shared string table.")
    items = table.findall(NS + "si")
    references = {}
    index_at = {}
    # Inventory every worksheet XML, including unlinked or hidden sheets.
    for name, raw in raws.items():
        if not WORKSHEET.fullmatch(name):
            continue
        seen = set()
        for cell in parse_xml(raw).iter(NS + "c"):
            address = cell.get("r")
            if not address or address in seen:
                raise ValueError("Invalid cell location.")
            seen.add(address)
            if cell.get("t") != "s":
                continue
            value = cell.findtext(NS + "v", "")
            if not value.isascii() or not value.isdigit() or int(value) >= len(items):
                raise ValueError("Invalid shared string reference.")
            references.setdefault(int(value), set()).add((name, address))
            index_at[(name, address)] = int(value)
    targets = {}
    for location, token in locations.items():
        if location not in index_at:
            raise ValueError("Unsupported protected cell structure.")
        if targets.setdefault(index_at[location], token) != token:
            raise ValueError("Ambiguous shared marker.")
    for index, token in targets.items():
        expected = {location for location in locations if index_at[location] == index}
        if references[index] != expected:
            raise ValueError("Shared marker referenced outside protected cells.")
        replace_rich_string(items[index], token, mapping[token])
    return serialize_part(table, raws[SHARED])


def restore_edited_workspace(envelope, baseline, edited, password):
    # Existing AES-GCM format authenticates the exact baseline and original.
    original = restore_workspace(envelope, baseline, password)
    if edited == baseline:
        return original
    before, base = inventory(original), inventory(baseline)
    current = located(edited)
    if before.keys() != base.keys() or residual_office(original, ("PVL_",))["matches_by_channel"]:
        raise ValueError("Unsupported baseline structure or marker collision.")
    mapping = {}
    plan = {}
    for key, cell in base.items():
        source = before[key]
        if source == cell:
            continue
        if (cell.kind not in STRING_KINDS or not TOKEN.fullmatch(cell.value)
                or not PART.fullmatch(cell.part) or not source.value):
            raise ValueError("Unsupported protected cell.")
        if mapping.setdefault(cell.value, source.value) != source.value:
            raise ValueError("Ambiguous pseudonym mapping.")
        # Exactly one string entry, no formula, same marker, same place.
        found = current.get((cell.part, cell.address), [])
        if len(found) != 1 or found[0].kind not in STRING_KINDS or found[0].value != cell.value:
            raise ValueError("Unsupported, moved or changed protected cell.")
        plan[(cell.part, cell.address)] = (found[0].kind, cell.value)
    if not plan:
        raise ValueError("No restorable protected cells.")
    with ZipFile(BytesIO(edited)) as archive:
        infos = archive.infolist()
        raws = {info.filename: archive.read(info.filename) for info in infos}
    updated = {}
    inline = {}
    for (part, address), (kind, token) in plan.items():
        if kind == "inlineStr":
            inline.setdefault(part, {})[address] = token
    for part, addresses in inline.items():
        updated[part] = restore_inline(raws[part], addresses, mapping)
    shared = {location: token for location, (kind, token) in plan.items() if kind == "s"}
    if shared:
        updated[SHARED] = restore_shared(raws, shared, mapping)
    output = BytesIO()
    with ZipFile(output, "w") as target:
        for info in infos:
            target.writestr(info, updated.get(info.filename, raws[info.filename]))
    restored = output.getvalue()
    extract_xlsx(restored)
    report = residual_office(restored, ("PVL_",))
    if report["matches_by_channel"] or report["opaque_parts"]:
        raise ValueError("Residual marker or opaque package part.")
    return restored
