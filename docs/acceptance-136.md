# Office and PDF acceptance matrix

This matrix is for repeatable Windows pilot acceptance with fictional documents. Unit tests generate OOXML and PDF inputs in memory; they do not establish Microsoft Office rendering, Office repair behavior, Windows save-dialog behavior, or visual PDF masking fidelity. Record aggregate outcomes only. Do not record document text, filenames, mappings, or codes.

## Run and record

Run `npm ci --offline --no-audit`, then `npm test`. For installed-pilot rows, use a fresh fictional case and the same release build on Windows x64. Mark each row Pass, Fail, or Not run; include build/version and date, but no document details. Stop and block the affected export path after a critical residual or incorrect restoration.

| Format / case | Synthetic setup and expected evidence | Installed-pilot observation | Status |
| --- | --- | --- | --- |
| DOCX accepted | Existing `src/docx.test.ts` round trips cover split runs, headers, notes, fields and residual checks. | Open in Word, edit split name across runs, save, reopen, restore with matching vault; inspect header and repair prompt. | Not run |
| DOCX rejected | Use wrong/changed code, protected residual, corrupt package and cancel export. | Confirm generic refusal, original unchanged, no partial/overwritten output. | Not run |
| XLSX accepted | Existing `src/xlsx.test.ts` fixtures exercise formulas, shared strings, references and hidden sheets. | Open/edit/save in Excel; verify formulas/references/hidden sheet and restore. | Not run |
| XLSX rejected | Wrong/changed code, residual in hidden content, malformed workbook and cancellation. | Confirm refusal and no partial/overwritten output. | Not run |
| PDF native | Existing `src/pdf*.test.ts` cover text readback and generated copy checks. | Inspect text, tables, masks and readback after export. | Not run |
| PDF scanned | Synthetic image-only page with fictional identifier. | Inspect OCR, image masking and text readback; verify low-confidence page blocks. | Not run |
| PDF mixed / rejected | Mixed text/image, uncertain line, residual and wrong code cases. | Verify page-by-page visual result, refusal and cancellation; original remains untouched. | Not run |

## Current supported scope and limitations

DOCX and XLSX parsing/reconstruction is limited to structures exercised by the existing tests. The synthetic tests do not emulate a full Microsoft Office save cycle. Unsupported or residual package content must prevent export according to the implementation's checks; fidelity of structures outside tested coverage is unverified. PDF readback checks its text layer, not whether image pixels or contextual clues remain visible. Scanned and mixed-page visual masking, tables, image-only identifiers, uncertain lines, Office repair prompts, Windows cancellation, and untouched-original behavior remain unverified until the installed-pilot rows are completed. Do not claim visual fidelity from unit-test success.

## Evidence boundary

Automated tests are repeatable synthetic evidence only. No Microsoft Office or installed Windows pilot was run for this record. Therefore all manual rows remain Not run, and this document is a test plan rather than a passing acceptance report.
