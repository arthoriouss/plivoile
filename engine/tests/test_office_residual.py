from io import BytesIO
import unittest
from zipfile import ZipFile

from plivoile_engine.office_residual import residual_office


def package(parts):
    stream = BytesIO()
    with ZipFile(stream, "w") as archive:
        for name, value in parts.items():
            archive.writestr(name, value)
    return stream.getvalue()


class OfficeResidualTests(unittest.TestCase):
    def test_split_runs_and_hidden_attributes_are_detected(self):
        data = package({
            "word/document.xml": "<p><t>Élodie </t><t>Brume</t></p>",
            "word/_rels/document.xml.rels": '<r target="test@example.invalid"/>',
            "docProps/core.xml": "<title>Élodie Brume</title>",
            "word/media/image.png": b"opaque synthetic fixture",
        })
        result = residual_office(data, ("ÉLODIE BRUME", "test@example.invalid"))
        self.assertGreater(result["matches_by_channel"]["xml-joined-text"], 0)
        self.assertGreater(result["matches_by_channel"]["xml-attributes"], 0)
        self.assertEqual(result["opaque_parts"], 1)
        self.assertNotIn("Élodie", str(result))
        self.assertTrue(result["requires_review"])

    def test_empty_result_does_not_authorize_export(self):
        result = residual_office(package({"xl/sharedStrings.xml": "<s>PVL_ABC12345</s>"}),
                                 ("Élodie Brume",))
        self.assertEqual(result["matches_by_channel"], {})
        self.assertFalse(result["complete_inspection"])
        self.assertTrue(result["requires_review"])

    def test_rejects_unsafe_xml_and_package_paths(self):
        for parts in ({"../outside": "x"}, {"word/document.xml": "<!DOCTYPE x><x/>"}):
            with self.assertRaises(ValueError):
                residual_office(package(parts), ("synthetic",))
