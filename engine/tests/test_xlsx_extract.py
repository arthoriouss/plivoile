import io
import unittest
from zipfile import ZipFile

from plivoile_engine.xlsx_extract import extract_xlsx


def fixture(extra=None):
    parts = {
        "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="RH" state="veryHidden" r:id="r1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/sharedStrings.xml": '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Élodie </t></r><r><t>Brume</t></r></si></sst>',
        "xl/worksheets/sheet1.xml": '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1"><f>SUM(1,2)</f><v>3</v></c><c r="C1" t="inlineStr"><is><t>🧾</t></is></c></row></sheetData></worksheet>',
        "xl/comments1.xml": "<comments/>",
    }
    parts.update(extra or {})
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        for path, content in parts.items():
            archive.writestr(path, content)
    return stream.getvalue()


class XlsxTests(unittest.TestCase):
    def test_inventory_hidden_sheet_rich_text_and_formulas(self):
        data = fixture()
        result = extract_xlsx(data)
        self.assertEqual(result.sheets, (("RH", "veryHidden"),))
        self.assertEqual([(c.address, c.value, c.kind) for c in result.cells],
                         [("A1", "Élodie Brume", "s"), ("B1", "SUM(1,2)", "formula"),
                          ("B1", "3", "n"), ("C1", "🧾", "inlineStr")])
        self.assertIn("xl/comments1.xml", result.uninspected_parts)

    def test_rejects_traversal_and_dtd(self):
        for extra in ({"../outside": "x"}, {"xl/sharedStrings.xml": "<!DOCTYPE sst><sst/>"}):
            with self.assertRaises(ValueError):
                extract_xlsx(fixture(extra))
