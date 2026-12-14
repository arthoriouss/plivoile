import unittest

from plivoile_engine.ocr_extended import layouts, VARIANTS, union_coverage


class ExtendedOcrTests(unittest.TestCase):
    def test_overlap_not_double_counted(self):
        target = (0, 0, 10, 10)
        self.assertEqual(union_coverage(target, [(0, 0, 6, 10), (4, 0, 8, 10)]), 0.8)
        self.assertEqual(union_coverage(target, [(-1, -1, 11, 11)]), 1)
        self.assertEqual(union_coverage(target, [(20, 20, 30, 30)]), 0)

    def test_layout_inventory(self):
        cases = layouts()
        self.assertEqual(len(cases), 8)
        self.assertEqual(len(VARIANTS), 4)
        self.assertEqual(len({name for name, _ in cases}), len(cases))
        for _, lines in cases:
            for line in lines:
                for value in line.sensitive:
                    self.assertEqual(line.text.count(value), 1)
