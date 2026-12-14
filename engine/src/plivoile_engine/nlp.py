"""Experimental local French NER via Presidio and spaCy.

Optional dependencies are deliberately imported only on construction. This
adapter is not connected to the desktop or to an export authorization path.
"""

from importlib import metadata
from typing import Iterable

from .contracts import Detection, analysis_response

MODEL_NAME = "fr_core_news_md"
EXPECTED_VERSIONS = {
    "presidio-analyzer": "2.2.366",
    "spacy": "3.8.21",
    "fr-core-news-md": "3.8.0",
}

# A location is not necessarily a complete postal address. Preserve that
# distinction in the benchmark instead of awarding incorrect ADR credit.
_LABELS = {
    "PERSON": "PER",
    "ORGANIZATION": "ORG",
    "LOCATION": "LOC",
}


def installed_versions() -> dict[str, str]:
    versions = {}
    for package, expected in EXPECTED_VERSIONS.items():
        try:
            actual = metadata.version(package)
        except metadata.PackageNotFoundError:
            raise RuntimeError("Required local NLP dependency is missing.") from None
        if actual != expected:
            raise RuntimeError("Unexpected local NLP dependency version.")
        versions[package] = actual
    return versions


def _convert_results(text: str, results: Iterable) -> list[Detection]:
    hits = []
    for result in results:
        kind = _LABELS.get(result.entity_type)
        if kind is None:
            raise ValueError("Unexpected NLP entity category.")
        # spaCy's standard NER does not expose calibrated entity probabilities.
        # Presidio uses a configured default score; do not present it as one.
        hits.append(Detection(result.start, result.end, kind, "presidio-spacy-fr"))
    analysis_response(text, hits)
    return sorted(hits, key=lambda hit: (hit.start, -hit.end, hit.kind))


class PresidioFrenchDetector:
    """Load an explicitly installed CPU model, never fetch a missing model."""

    def __init__(self) -> None:
        self.versions = installed_versions()
        import spacy
        from presidio_analyzer import AnalyzerEngine, RecognizerRegistry
        from presidio_analyzer.nlp_engine import NerModelConfiguration, SpacyNlpEngine
        from presidio_analyzer.predefined_recognizers import SpacyRecognizer

        class LocalSpacyEngine(SpacyNlpEngine):
            def load(self) -> None:
                # The upstream loader can download missing packages. Use only
                # spaCy's local package loader, and propagate any failure.
                spacy.require_cpu()
                if not spacy.util.is_package(MODEL_NAME):
                    raise RuntimeError("French NLP model is not installed locally.")
                self.nlp = {"fr": spacy.load(MODEL_NAME)}

        config = NerModelConfiguration(
            model_to_presidio_entity_mapping={
                "PER": "PERSON",
                "ORG": "ORGANIZATION",
                "LOC": "LOCATION",
            },
            labels_to_ignore=["MISC"],
        )
        engine = LocalSpacyEngine(
            models=[{"lang_code": "fr", "model_name": MODEL_NAME}],
            ner_model_configuration=config,
        )
        engine.load()
        registry = RecognizerRegistry(supported_languages=["fr"])
        registry.add_recognizer(
            SpacyRecognizer(
                supported_language="fr",
                supported_entities=list(_LABELS),
            )
        )
        # Only the selected local NER recognizer is installed in this registry.
        # FrenchRules supplies structured candidates independently.
        self._local_nlp_engine = engine
        self._analyzer = AnalyzerEngine(
            registry=registry,
            nlp_engine=engine,
            supported_languages=["fr"],
            log_decision_process=False,
        )

    def business_detector(self):
        from .business_recognizers import PresidioBusinessDetector

        return PresidioBusinessDetector(self._local_nlp_engine)

    def detect(self, text: str) -> list[Detection]:
        if not text:
            return []
        results = self._analyzer.analyze(
            text=text,
            language="fr",
            entities=list(_LABELS),
            score_threshold=0.0,
            return_decision_process=False,
        )
        return _convert_results(text, results)
