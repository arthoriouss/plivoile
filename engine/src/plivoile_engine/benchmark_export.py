"""Export the synthetic benchmark corpora as JSON for the desktop rules.

The desktop app detects with TypeScript rules; this file lets it measure
them against the same invented cases. Output holds no client data.
"""

import json
import sys

from . import benchmark_corpus as v1
from . import benchmark_corpus_v2 as v2
from . import benchmark_extended as ext_a
from . import benchmark_extension_b as ext_b
from . import benchmark_extension_c as ext_c


def _cases(version, suite, samples):
    return [
        {
            "corpus": version,
            "suite": suite,
            "id": c.id,
            "split": c.split,
            "difficulty": c.difficulty,
            "domain": c.domain,
            "text": c.text,
            "expected": [list(item) for item in c.expected],
        }
        for c in samples
    ]


def export() -> list[dict]:
    cases = _cases(v1.CORPUS_VERSION, "core", v1.corpus())
    for suite in v2.SUITES:
        cases += _cases(v2.CORPUS_VERSION, suite, v2.corpus(suite))
    for module in (ext_a, ext_b, ext_c):
        cases += _cases(module.CORPUS_VERSION, "core", module.corpus())
    return cases


def main() -> None:
    # Offsets are code points in Python; JavaScript reads UTF-16, so
    # the consumer converts them.
    json.dump(export(), sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
