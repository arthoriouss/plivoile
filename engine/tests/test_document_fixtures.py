"""Synthetic OOXML fixtures: define regressions before building parsers.

These tests verify fixture contents, not Plivoile's document support.
"""

from io import BytesIO
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"


def package(parts: dict[str, str]) -> bytes:
    buffer = BytesIO()
    with ZipFile(buffer, "w", ZIP_DEFLATED) as archive:
        for name, xml in parts.items():
            archive.writestr(name, xml)
    return buffer.getvalue()


def docx_fixture() -> bytes:
    return package(
        {
            "[Content_Types].xml": f'''<Types xmlns="{CT}">
              <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
              <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
            </Types>''',
            "_rels/.rels": f'''<Relationships xmlns="{PKG}">
              <Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/>
            </Relationships>''',
            "word/document.xml": f'''<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>
              <w:p><w:r><w:t xml:space="preserve">Signature de </w:t></w:r>
                <w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Léa </w:t></w:r>
                <w:r><w:rPr><w:b/></w:rPr><w:t>Martin</w:t></w:r>
                <w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve"> — mandat</w:t></w:r>
              </w:p>
              <w:p><w:r><w:t xml:space="preserve">Léa </w:t></w:r>
                <w:hyperlink r:id="rId1"><w:r><w:t>Martin</w:t></w:r></w:hyperlink>
              </w:p>
              <w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid>
                <w:tr><w:tc><w:p><w:r><w:t>Orme Fictif SAS</w:t></w:r></w:p></w:tc></w:tr>
              </w:tbl><w:sectPr/>
            </w:body></w:document>''',
            "word/_rels/document.xml.rels": f'''<Relationships xmlns="{PKG}">
              <Relationship Id="rId1" Type="{R}/hyperlink" Target="https://example.invalid/lea-martin" TargetMode="External"/>
            </Relationships>''',
        }
    )


def xlsx_fixture() -> bytes:
    return package(
        {
            "[Content_Types].xml": f'''<Types xmlns="{CT}">
              <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
              <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
              <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
              <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
            </Types>''',
            "_rels/.rels": f'''<Relationships xmlns="{PKG}">
              <Relationship Id="rId1" Type="{R}/officeDocument" Target="xl/workbook.xml"/>
            </Relationships>''',
            "xl/workbook.xml": f'''<workbook xmlns="{S}" xmlns:r="{R}"><sheets>
              <sheet name="Ledger" sheetId="1" r:id="rId1"/>
              <sheet name="Hidden" sheetId="2" state="hidden" r:id="rId2"/>
            </sheets></workbook>''',
            "xl/_rels/workbook.xml.rels": f'''<Relationships xmlns="{PKG}">
              <Relationship Id="rId1" Type="{R}/worksheet" Target="worksheets/sheet1.xml"/>
              <Relationship Id="rId2" Type="{R}/worksheet" Target="worksheets/sheet2.xml"/>
            </Relationships>''',
            "xl/worksheets/sheet1.xml": f'''<worksheet xmlns="{S}"><sheetData>
              <row r="2"><c r="A2" t="inlineStr"><is><t>Léa Martin</t></is></c><c r="B2"><v>10</v></c></row>
              <row r="3"><c r="B3"><v>20</v></c></row>
              <row r="4"><c r="B4"><f>SUM(B2:B3)</f><v>30</v></c></row>
              <row r="1000"><c r="A1000" t="inlineStr"><is><t>Orme Fictif SAS</t></is></c></row>
            </sheetData></worksheet>''',
            "xl/worksheets/sheet2.xml": f'''<worksheet xmlns="{S}"><sheetData>
              <row r="1"><c r="A1" t="inlineStr"><is><t>Horizon Fictif</t></is></c></row>
            </sheetData></worksheet>''',
        }
    )


class DocumentFixtureTests(unittest.TestCase):
    def test_docx_has_split_identity_styles_hyperlink_and_table(self):
        with ZipFile(BytesIO(docx_fixture())) as archive:
            self.assertIsNone(archive.testzip())
            root = ET.fromstring(archive.read("word/document.xml"))
            paragraphs = root.findall(f".//{{{W}}}p")
            texts = [node.text for node in paragraphs[0].iter(f"{{{W}}}t")]
            self.assertEqual(texts, ["Signature de ", "Léa ", "Martin", " — mandat"])
            self.assertEqual(len(paragraphs[0].findall(f".//{{{W}}}b")), 2)
            self.assertIsNotNone(paragraphs[0].find(f".//{{{W}}}i"))
            self.assertIsNotNone(paragraphs[1].find(f".//{{{W}}}hyperlink"))
            self.assertIsNotNone(root.find(f".//{{{W}}}tbl"))
            relationships = ET.fromstring(archive.read("word/_rels/document.xml.rels"))
            self.assertEqual(relationships[0].get("TargetMode"), "External")

    def test_xlsx_has_formula_cache_hidden_sheet_and_late_row(self):
        with ZipFile(BytesIO(xlsx_fixture())) as archive:
            self.assertIsNone(archive.testzip())
            workbook = ET.fromstring(archive.read("xl/workbook.xml"))
            sheets = workbook.findall(f".//{{{S}}}sheet")
            self.assertEqual(sheets[1].get("state"), "hidden")
            sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
            cells = {cell.get("r"): cell for cell in sheet.iter(f"{{{S}}}c")}
            self.assertEqual(cells["B4"].findtext(f"{{{S}}}f"), "SUM(B2:B3)")
            self.assertEqual(cells["B4"].findtext(f"{{{S}}}v"), "30")
            self.assertEqual(cells["A1000"].findtext(f".//{{{S}}}t"), "Orme Fictif SAS")
            hidden = ET.fromstring(archive.read("xl/worksheets/sheet2.xml"))
            self.assertEqual(hidden.findtext(f".//{{{S}}}t"), "Horizon Fictif")
