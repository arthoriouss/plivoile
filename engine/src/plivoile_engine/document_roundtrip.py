"""Synthetic document transformation benchmark, not an export policy."""
from dataclasses import dataclass
from io import BytesIO
import json
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from zipfile import ZipFile

from .business_recognizers import business_candidates
from .detection import FrenchRules
from .docx_extract import extract_docx, W
from .docx_reversible import TextEdit, pseudonymize_runs, restore_exact as restore_word
from .docx_edited_restore import restore_edited_copy
from .xlsx_extract import extract_xlsx
from .xlsx_reversible import CellEdit, pseudonymize_inline_cells, restore_exact as restore_excel

VERSION = "document-roundtrip-pilot-v1"
ADDITION = " ; contrôle ajouté"


@dataclass(frozen=True)
class Case:
    format: str
    text: str
    expected: tuple[tuple[str, str], ...]
    hidden_value: str | None = None


def cases():
    return (
        Case("docx", "Mme Élodie Brume. Contact : test@example.invalid",
             (("PER", "Élodie Brume"), ("EMAIL", "test@example.invalid"))),
        Case("docx", "Facture INV-203 ; Matricule RH-42",
             (("REF", "INV-203"), ("EMP", "RH-42"))),
        Case("docx", "Contact : Lila Songeclair", (("PER", "Lila Songeclair"),)),
        Case("xlsx", "test@example.invalid", (("EMAIL", "test@example.invalid"),)),
        Case("xlsx", "Atelier Fictif SAS", (("ORG", "Atelier Fictif SAS"),)),
        Case("xlsx", "06 00 00 00 00", (("TEL", "06 00 00 00 00"),),
             hidden_value="06 00 00 00 00"),
    )


def package(parts):
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        for name, value in parts.items():
            archive.writestr(name, value)
    return output.getvalue()


def word_fixture(text):
    middle = len(text) // 2
    body = "".join(f'<w:r><w:t xml:space="preserve">{escape(part)}</w:t></w:r>'
                   for part in (text[:middle], text[middle:]))
    return package({"word/document.xml":
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body><w:p>{body}</w:p></w:body></w:document>'})


def excel_fixture(text, hidden_value):
    parts = {
        "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Simulation" state="veryHidden" r:id="r1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="A1" t="inlineStr"><is><t>'
        + escape(text) + '</t></is></c><c r="B1"><f>SUM(1,2)</f><v>3</v></c></row></sheetData></worksheet>',
    }
    if hidden_value is not None:
        parts["docProps/core.xml"] = "<title>" + escape(hidden_value) + "</title>"
    return package(parts)


def residual(data, values):
    """Known-value fixture oracle; deliberately independent of detector output."""
    with ZipFile(BytesIO(data)) as archive:
        for name in archive.namelist():
            raw = archive.read(name)
            if any(value.encode("utf-8") in raw for value in values):
                return True
            if name.endswith((".xml", ".rels")):
                joined = "".join(ET.fromstring(raw).itertext())
                if any(value in joined for value in values):
                    return True
    return False


def edited_word(data):
    with ZipFile(BytesIO(data)) as archive:
        output = BytesIO()
        with ZipFile(output, "w") as target:
            for info in archive.infolist():
                raw = archive.read(info.filename)
                if info.filename == "word/document.xml":
                    root = ET.fromstring(raw)
                    last = list(root.iter(W + "t"))[-1]
                    last.text = (last.text or "") + ADDITION
                    last.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
                    raw = ET.tostring(root, encoding="utf-8", xml_declaration=True)
                target.writestr(info, raw)
    return output.getvalue()


def evaluate():
    report = {"version": VERSION, "documents": 0, "gold_occurrences": 0,
              "exact_candidates": 0, "false_candidates": 0,
              "documents_with_exact_detection": 0, "gold_assisted_copies": 0,
              "known_residual_documents": 0, "byte_exact_restores": 0,
              "edited_word_restores": 0, "edited_word_attempts": 0,
              "formula_preserved": 0, "excel_documents": 0}
    for case in cases():
        report["documents"] += 1
        gold = set()
        for kind, value in case.expected:
            if case.text.count(value) != 1:
                raise ValueError("Ambiguous fixture annotation.")
            start = case.text.index(value)
            gold.add((start, start + len(value), kind))
        actual = {(h.start, h.end, h.kind) for h in
                  (*FrenchRules().detect(case.text), *business_candidates(case.text))}
        report["gold_occurrences"] += len(gold)
        report["exact_candidates"] += len(gold & actual)
        report["false_candidates"] += len(actual - gold)
        report["documents_with_exact_detection"] += int(actual == gold)
        # Gold-assisted plan models explicit approval of fixture annotations.
        # It is kept separate from measured automatic detection.
        if case.format == "docx":
            source = word_fixture(case.text)
            edits = tuple(TextEdit("word/document.xml", 0, start, end,
                                   case.text[start:end], f"PVL_{index:08d}")
                          for index, (start, end, _) in enumerate(sorted(gold), 1))
            copy, snapshot = pseudonymize_runs(source, edits)
            restored = restore_word(copy, snapshot)
            modified = edited_word(copy)
            edited = restore_edited_copy(copy, modified, snapshot, edits)
            report["edited_word_attempts"] += 1
            text = extract_docx(edited).paragraphs[0].text
            report["edited_word_restores"] += int(text == case.text + ADDITION)
        else:
            report["excel_documents"] += 1
            source = excel_fixture(case.text, case.hidden_value)
            if len(gold) != 1 or next(iter(gold))[:2] != (0, len(case.text)):
                raise ValueError("Unsupported fixture cell plan.")
            copy, snapshot = pseudonymize_inline_cells(source, (
                CellEdit("xl/worksheets/sheet1.xml", "A1", case.text, "PVL_00000001"),
            ))
            restored = restore_excel(copy, snapshot)
            cells = extract_xlsx(copy).cells
            report["formula_preserved"] += int(any(
                cell.address == "B1" and cell.kind == "formula" and cell.value == "SUM(1,2)"
                for cell in cells))
        report["gold_assisted_copies"] += 1
        report["byte_exact_restores"] += int(restored == source)
        report["known_residual_documents"] += int(residual(copy, tuple(
            value for _, value in case.expected)))
    report["note"] = (
        "Six minimal synthetic packages. Detection is measured separately from "
        "gold-assisted edits. Word edits are simulated locally. No Claude calls, "
        "encrypted vault integration, real Office rendering, or export approval."
    )
    return report


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
