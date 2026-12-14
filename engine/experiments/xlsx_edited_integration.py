import unittest
from io import BytesIO
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from plivoile_engine.detection import FrenchRules
from plivoile_engine.document_roundtrip import excel_fixture
from plivoile_engine.ooxml_xml import declarations
from plivoile_engine.xlsx_extract import extract_xlsx
from plivoile_engine.xlsx_review import review_workbook
from plivoile_engine.xlsx_workspace import create_workspace
from plivoile_engine.xlsx_edited_restore import restore_edited_workspace

PASSWORD = "synthetic-password-only"
VALUE = "test@example.invalid"
SHEET = "xl/worksheets/sheet1.xml"
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
ROOT = (
    f'<worksheet xmlns="{MAIN}" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    f'xmlns:mc="{MC}" mc:Ignorable="x14ac xr" '
    'xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" '
    'xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" '
    'xr:uid="{00000000-0001-0000-0000-000000000000}">'
)
PROLOG = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'


def changed(data, old, new, part=SHEET):
    output = BytesIO()
    with ZipFile(BytesIO(data)) as archive, ZipFile(output, "w") as target:
        for info in archive.infolist():
            raw = archive.read(info.filename)
            if info.filename == part:
                raw = raw.replace(old, new)
            target.writestr(info, raw)
    return output.getvalue()


def excel_like(rows, strings):
    """A complete synthetic package laid out the way Excel saves it, built in memory."""
    shared = "".join(f"<si><t>{s}</t></si>" for s in strings)
    parts = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": PROLOG + f'<workbook xmlns="{MAIN}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="{MC}" mc:Ignorable="x15" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main"><sheets><sheet name="Feuil1" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
        SHEET: PROLOG + ROOT + "<sheetData>" + rows + "</sheetData></worksheet>",
        "xl/sharedStrings.xml": PROLOG + f'<sst xmlns="{MAIN}" count="{len(strings)}" uniqueCount="{len(strings)}">{shared}</sst>',
    }
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        for name, value in parts.items():
            archive.writestr(name, value)
    return output.getvalue()


def protect(original, locations):
    return create_workspace(original, review_workbook(original, FrenchRules()),
                            locations, PASSWORD)[:2]


def values(data):
    return {cell.address: cell.value for cell in extract_xlsx(data).cells if cell.kind != "formula"}


def ignorable_declared(data):
    with ZipFile(BytesIO(data)) as archive:
        for name in archive.namelist():
            if not name.endswith(".xml"):
                continue
            raw = archive.read(name)
            prefixes = ET.fromstring(raw).get("{%s}Ignorable" % MC, "").split()
            if any(prefix not in declarations(raw) for prefix in prefixes):
                return False
    return True


def resave_as_shared(data):
    """What Excel does on save: the inline marker in A1 becomes shared string 0."""
    with ZipFile(BytesIO(data)) as archive:
        token = next(c.value for c in extract_xlsx(data).cells if c.address == "A1")
        sheet = archive.read(SHEET).decode("utf-8")
    start = sheet.index('<c r="A1"')
    end = sheet.index("</c>", start) + len("</c>")
    sheet = sheet[:start] + '<c r="A1" t="s"><v>0</v></c>' + sheet[end:]
    output = BytesIO()
    with ZipFile(BytesIO(data)) as archive, ZipFile(output, "w") as target:
        for info in archive.infolist():
            raw = sheet.encode("utf-8") if info.filename == SHEET else archive.read(info.filename)
            target.writestr(info, raw)
        target.writestr("xl/sharedStrings.xml", f'<sst xmlns="{MAIN}" count="1" uniqueCount="1"><si><t>{token}</t></si></sst>')
    return output.getvalue()


class EditedWorkbookTests(unittest.TestCase):
    def test_exact_location_restore_and_rejection(self):
        original = excel_fixture(VALUE, None)
        copy, envelope = protect(original, ((SHEET, "A1"),))
        token = values(copy)["A1"]
        edited = changed(copy, b"SUM(1,2)", b"SUM(2,3)")
        restored = restore_edited_workspace(envelope, copy, edited, PASSWORD)
        self.assertTrue(any(c.value == "SUM(2,3)" for c in extract_xlsx(restored).cells))
        self.assertEqual(values(restored)["A1"], VALUE)
        self.assertEqual(restore_edited_workspace(envelope, copy, copy, PASSWORD), original)
        for bad in (changed(copy, token.encode(), b"modified"),
                    changed(copy, b"SUM(1,2)", token.encode()),
                    changed(copy, b'r="A1"', b'r="C1"')):
            with self.assertRaises(ValueError):
                restore_edited_workspace(envelope, copy, bad, PASSWORD)
        with self.assertRaises(ValueError):
            restore_edited_workspace(envelope, copy, edited, "wrong-synthetic-password")

    def test_excel_namespaces_survive_restoration(self):
        original = excel_like(
            '<row r="1" x14ac:dyDescent="0.25"><c r="A1" t="inlineStr"><is><t>'
            + VALUE + '</t></is></c><c r="B1"><f>SUM(1,2)</f><v>3</v></c></row>', [])
        copy, envelope = protect(original, ((SHEET, "A1"),))
        self.assertTrue(ignorable_declared(copy))
        restored = restore_edited_workspace(
            envelope, copy, changed(copy, b"SUM(1,2)", b"SUM(2,3)"), PASSWORD)
        self.assertTrue(ignorable_declared(restored))
        self.assertEqual(values(restored)["A1"], VALUE)

    def test_shared_string_baseline(self):
        # Excel stores text as shared strings: the copy keeps them there.
        original = excel_like(
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="A2" t="s"><v>0</v></c>'
            '<c r="B1"><f>SUM(1,2)</f><v>3</v></c></row>', [VALUE])
        copy, envelope = protect(original, ((SHEET, "A1"), (SHEET, "A2")))
        self.assertTrue(values(copy)["A1"].startswith("PVL_"))
        restored = restore_edited_workspace(
            envelope, copy, changed(copy, b"SUM(1,2)", b"SUM(2,3)"), PASSWORD)
        self.assertEqual((values(restored)["A1"], values(restored)["A2"]), (VALUE, VALUE))
        self.assertTrue(ignorable_declared(restored))
        # A third cell pointing at the marker would receive the original value.
        leak = changed(copy, b'<c r="B1">', b'<c r="C1" t="s"><v>0</v></c><c r="B1">')
        with self.assertRaises(ValueError):
            restore_edited_workspace(envelope, copy, leak, PASSWORD)

    def test_inline_copy_resaved_as_shared_strings(self):
        original = excel_fixture(VALUE, None)
        copy, envelope = protect(original, ((SHEET, "A1"),))
        restored = restore_edited_workspace(envelope, copy, resave_as_shared(copy), PASSWORD)
        self.assertEqual(values(restored)["A1"], VALUE)
        moved = changed(resave_as_shared(copy), b'r="A1"', b'r="C1"')
        with self.assertRaises(ValueError):
            restore_edited_workspace(envelope, copy, moved, PASSWORD)

    def test_openpyxl_round_trip(self):
        try:
            import openpyxl
        except ImportError:
            self.skipTest("openpyxl is installed by the experiment workflow only.")
        original = excel_like(
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><f>SUM(1,2)</f><v>3</v></c></row>',
            [VALUE])
        copy, envelope = protect(original, ((SHEET, "A1"),))
        book = openpyxl.load_workbook(BytesIO(copy))
        book.active["C1"] = "Commentaire ajouté"
        saved = BytesIO()
        book.save(saved)
        restored = restore_edited_workspace(envelope, copy, saved.getvalue(), PASSWORD)
        self.assertEqual(values(restored)["A1"], VALUE)
        self.assertEqual(values(restored)["C1"], "Commentaire ajouté")
