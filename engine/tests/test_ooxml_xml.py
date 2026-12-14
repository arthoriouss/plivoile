import unittest
from io import BytesIO
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from plivoile_engine.ooxml_xml import declarations, serialize_part
from plivoile_engine.xlsx_reversible import CellEdit, pseudonymize_inline_cells

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
# Root element as Excel writes it: x14ac and xr16 appear only in mc:Ignorable.
SHEET = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
    f'<worksheet xmlns="{MAIN}" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    f'xmlns:mc="{MC}" mc:Ignorable="x14ac xr xr2 xr3 xr16" '
    'xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" '
    'xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" '
    'xmlns:xr2="http://schemas.microsoft.com/office/spreadsheetml/2015/revision2" '
    'xmlns:xr3="http://schemas.microsoft.com/office/spreadsheetml/2016/revision3" '
    'xmlns:xr16="http://schemas.microsoft.com/office/spreadsheetml/2017/revision16" '
    'xr:uid="{00000000-0001-0000-0000-000000000000}">'
    '<sheetData><row r="1" spans="1:2"><c r="A1" t="inlineStr"><is><t>Synthétique</t></is></c>'
    '<c r="B1"><f>SUM(1,2)</f><v>3</v></c></row></sheetData></worksheet>'
).encode("utf-8")


def ignorable_declared(raw):
    root = ET.fromstring(raw)
    found = declarations(raw)
    prefixes = root.get("{%s}Ignorable" % MC, "").split()
    return bool(prefixes) and all(prefix in found for prefix in prefixes)


class SerializePartTests(unittest.TestCase):
    def test_keeps_prefixes_and_ignorable_declarations(self):
        root = ET.fromstring(SHEET)
        out = serialize_part(root, SHEET)
        self.assertEqual(declarations(out), declarations(SHEET))
        self.assertTrue(ignorable_declared(out))
        self.assertNotIn(b"ns0:", out)
        self.assertTrue(out.startswith(b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'))
        self.assertIn(b'<worksheet xmlns="', out)
        self.assertNotIn("xmlns:x14ac", root.attrib)  # The tree is left untouched.

    def test_plain_elementtree_loses_them(self):
        # The defect this module exists for: kept as a guard on the premise.
        out = ET.tostring(ET.fromstring(SHEET), encoding="utf-8", xml_declaration=True)
        self.assertFalse(ignorable_declared(out))

    def test_edit_survives_and_xml_space_uses_xml_prefix(self):
        root = ET.fromstring(SHEET)
        text = root.find(".//{%s}t" % MAIN)
        text.text = "PVL_ABCDEF12"
        text.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        out = serialize_part(root, SHEET)
        self.assertIn(b'<t xml:space="preserve">PVL_ABCDEF12</t>', out)

    def test_rejects_new_namespace_and_ambiguous_prefix(self):
        root = ET.fromstring(SHEET)
        root.set("{urn:example:new}flag", "1")
        with self.assertRaises(ValueError):
            serialize_part(root, SHEET)
        raw = (f'<worksheet xmlns="{MAIN}" xmlns:a="urn:one">'
               '<sheetData xmlns:a="urn:two"/></worksheet>').encode()
        with self.assertRaises(ValueError):
            serialize_part(ET.fromstring(raw), raw)

    def test_reversible_copy_keeps_excel_namespaces(self):
        output = BytesIO()
        with ZipFile(output, "w") as archive:
            archive.writestr("xl/workbook.xml", f'<workbook xmlns="{MAIN}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Feuil1" sheetId="1" r:id="rId1"/></sheets></workbook>')
            archive.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
            archive.writestr("xl/worksheets/sheet1.xml", SHEET)
        copy, _ = pseudonymize_inline_cells(output.getvalue(), (
            CellEdit("xl/worksheets/sheet1.xml", "A1", "Synthétique", "PVL_ABCDEF12"),))
        with ZipFile(BytesIO(copy)) as archive:
            self.assertTrue(ignorable_declared(archive.read("xl/worksheets/sheet1.xml")))


if __name__ == "__main__":
    unittest.main()
