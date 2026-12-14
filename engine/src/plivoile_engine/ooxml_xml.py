"""Serialize an edited OOXML part with its original namespace prefixes.

ElementTree renames prefixes (ns0, ns1...) and drops declarations that no
element uses. Office relies on prefixes inside attribute values, such as
mc:Ignorable="x14ac", so both behaviours produce files Excel and Word reject.
"""
from io import BytesIO
import re
import threading
from xml.etree import ElementTree as ET

XML_NS = "http://www.w3.org/XML/1998/namespace"
DECLARATION = re.compile(r'<\?xml[^>]*\?>')
_lock = threading.Lock()


def declarations(raw: bytes) -> dict[str, str]:
    """Return prefix -> URI for every declaration, in document order."""
    found = {}
    for _, (prefix, uri) in ET.iterparse(BytesIO(raw), events=("start-ns",)):
        if found.setdefault(prefix, uri) != uri:
            raise ValueError("Ambiguous namespace prefix.")
    return found


def _namespace(name):
    return name[1:].split("}", 1)[0] if isinstance(name, str) and name[:1] == "{" else None


def serialize_part(root: ET.Element, raw: bytes) -> bytes:
    """Serialize root, keeping the prefixes and declarations found in raw."""
    found = declarations(raw)
    chosen = {}
    for prefix, uri in found.items():
        chosen.setdefault(uri, prefix)
    default = found.get("")
    used = set()
    for node in root.iter():
        if not isinstance(node.tag, str):
            continue
        uri = _namespace(node.tag)
        if uri is None and default is not None:
            raise ValueError("Unqualified element under a default namespace.")
        used.add(uri)
        for key in node.keys():
            uri = _namespace(key)
            if uri is not None and chosen.get(uri) == "":
                raise ValueError("Attribute in the default namespace.")
            used.add(uri)
    used.discard(None)
    if used - set(chosen) - {XML_NS}:
        raise ValueError("Namespace introduced by the edit.")
    # Declarations ElementTree will not emit itself: unused ones, or a second
    # prefix for the same URI. They are kept as literal attributes.
    literal = {("xmlns:" + prefix if prefix else "xmlns"): uri
               for prefix, uri in found.items()
               if uri not in used or chosen[uri] != prefix}
    if any(key in root.attrib for key in literal):
        raise ValueError("Unexpected literal namespace attribute.")
    head = DECLARATION.match(raw.decode("utf-8-sig").lstrip())
    prolog = (head.group(0) if head and re.search(r'encoding=["\']utf-8["\']', head.group(0), re.I)
              else '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
    with _lock:
        # register_namespace edits this same private map; restore it afterwards.
        saved = dict(ET._namespace_map)
        try:
            ET._namespace_map.clear()
            ET._namespace_map[XML_NS] = "xml"
            for uri, prefix in chosen.items():
                if uri != XML_NS:
                    ET._namespace_map[uri] = prefix
            root.attrib.update(literal)
            body = ET.tostring(root, encoding="unicode")
        finally:
            for key in literal:
                root.attrib.pop(key, None)
            ET._namespace_map.clear()
            ET._namespace_map.update(saved)
    return (prolog + "\r\n" + body).encode("utf-8")
