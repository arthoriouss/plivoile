"""Bundle the Microsoft Visual C++ runtime that the staged engine imports.

A fresh Windows installation has no Visual C++ Redistributable: native
extensions such as onnxruntime then fail to load, even though the build
machine runs them. Copies sit next to python.exe, a folder Windows searches
first, so the engine never depends on what the target machine installed.
"""
import os
from pathlib import Path
import shutil
import struct

# Files of the Visual C++ Redistributable, never part of Windows itself.
VC_PREFIXES = ("msvcp140", "vcruntime140", "concrt140", "vcomp140")


def imports(data: bytes):
    """DLL names in the import table of a PE file, lower case; [] otherwise."""
    if data[:2] != b"MZ" or len(data) < 0x40:
        return []
    pe = struct.unpack_from("<I", data, 0x3C)[0]
    if data[pe:pe + 4] != b"PE\0\0":
        return []
    sections, optional_size = struct.unpack_from("<H12xH", data, pe + 6)
    optional = pe + 24
    magic = struct.unpack_from("<H", data, optional)[0]
    directories = optional + (112 if magic == 0x20B else 96)
    table = struct.unpack_from("<I", data, directories + 8)[0]
    headers = [struct.unpack_from("<8xIIII", data, optional + optional_size + 40 * i)
               for i in range(sections)]

    def offset(rva):
        for size, address, raw_size, raw in headers:
            if address <= rva < address + max(size, raw_size):
                return rva - address + raw
        raise ValueError("Import outside every section.")

    names = []
    if not table:
        return names
    at = offset(table)
    while any(entry := struct.unpack_from("<5I", data, at)):
        start = offset(entry[3])
        names.append(data[start:data.index(b"\0", start)].decode("ascii").lower())
        at += 20
    return names


def missing(root: Path):
    """Visual C++ runtime DLLs imported under root but not present in it."""
    files = [p for p in root.rglob("*") if p.suffix.lower() in (".dll", ".pyd", ".exe")]
    present = {p.name.lower() for p in files}
    needed = set()
    for path in files:
        needed.update(name for name in imports(path.read_bytes())
                      if name.startswith(VC_PREFIXES))
    return sorted(needed - present)


def bundle(root: Path, runtime: Path, system: Path | None = None):
    """Copy each missing runtime DLL into runtime, or fail before staging ends."""
    system = system or Path(os.environ["SystemRoot"]) / "System32"
    for name in missing(root):
        source = system / name
        if not source.is_file():
            raise RuntimeError(f"Visual C++ runtime file {name} not found on this machine.")
        shutil.copy2(source, runtime / name)
    left = missing(root)
    if left:
        raise RuntimeError("Visual C++ runtime still missing: " + ", ".join(left))
