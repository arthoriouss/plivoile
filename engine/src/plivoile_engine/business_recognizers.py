"""Experimental contextual French business candidates and Presidio registration.

No client data, network access, or optional imports at module import time.
"""

import re

from .contracts import Detection, analysis_response

POLICY_VERSION = "fr-business-v2"
KINDS = ("ADR", "DOB", "EMP", "NIR", "REF")
_H = r"[ \t\u00a0\u202f]"
_SEP = rf"{_H}*(?:[:=]{_H}*)?"
_CODE = r"(?=[A-Za-z0-9._/-]*[0-9])[A-Za-z0-9]+(?:[-/._][A-Za-z0-9]+)*"
# Context is mandatory for IDs that could otherwise be amounts or ledger codes.
_EMP_LABEL = r"(?i:matricule(?:[ \t]+(?:de[ \t]+paie|(?:de[ \t]+l[ae][ \t]+|du[ \t]+)?salari[ée]e?|de[ \t]+simulation))?|(?:code|identifiant)[ \t]+(?:du[ \t]+|de[ \t]+la[ \t]+)?salari[ée]e?)"
_REF_LABEL = r"(?i:facture|avoir|dossier|pi[eè]ce(?:[ \t]+comptable)?|r[ée]f[ée]rence(?:[ \t]+(?:interne|documentaire|de[ \t]+facture))?|mandat(?:[ \t]+(?:SEPA|de[ \t]+repr[ée]sentation))?|justificatif|feuille[ \t]+de[ \t]+travail|lettre[ \t]+de[ \t]+mission)"
_LIB_LABEL = r"(?i:libell[ée](?:[ \t]+(?:du[ \t]+|de[ \t]+la[ \t]+|de[ \t]+l['’][ \t]*)(?:virement|pr[ée]l[èe]vement|paiement|r[èe]glement|op[ée]ration|[ée]criture))?)"
_NIR_LABEL = r"(?i:(?:NIR|(?:(?:num[ée]ro|n[°º])[ \t]+(?:de[ \t]+)?)?s[ée]curit[ée][ \t]+sociale)(?:[ \t]+(?:fictif|de[ \t]+simulation|de[ \t]+test))?)"
_DOB_LABEL = r"(?i:date[ \t]+de[ \t]+naissance|naissance|n[ée]e?[ \t]+le)"
_MONTH = r"(?i:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)"
_DATE = rf"(?:[0-9]{{1,2}}[./-][0-9]{{1,2}}[./-][0-9]{{4}}|[0-9]{{1,2}}(?:er)?{_H}+{_MONTH}{_H}+[0-9]{{4}})"
# Accounting vocabulary that a reference label can precede without naming
# anyone: fiscal years and periods, VAT codes, FEC exports, amounts.
_YEAR = r"(?:19|20)[0-9]{2}"
_PUBLIC_REF = re.compile(
    rf"(?i:{_YEAR}(?:[-/]{_YEAR})?"
    rf"|{_YEAR}[-/ ]?(?:T[1-4]|S[12]|Q[1-4]|M(?:0?[1-9]|1[0-2]))"
    rf"|(?:T[1-4]|S[12]|Q[1-4])[-/ ]?{_YEAR}"
    r"|TVA[0-9]{1,2}(?:[.,][0-9]{1,2})?"
    rf"|FEC(?:[-_]?{_YEAR})?"
    r"|[0-9]+(?:[.,][0-9]+)?(?:K?EUR|HT|TTC))")
_NIR = rf"[0-9](?:{_H}?[0-9]){{14}}"
# Case-sensitive proper-name tokens keep the street/city heuristic bounded.
_CAP = r"[A-ZÀ-ÖØ-Þ][^\W\d_]*(?:[-’'][^\W\d_]+)*"
_PARTICLE = r"(?:de|du|des|la|le|les|d[’'])"
_STREET_TYPE = r"(?i:rue|avenue|av\.|boulevard|bd\.|all[ée]e|impasse|chemin|route|place|passage|quai|cours)"
_STREET_NAME = rf"(?:{_PARTICLE}{_H}+)*{_CAP}(?:{_H}+(?:{_PARTICLE}{_H}+)*{_CAP}){{0,4}}"
_CITY = rf"(?:[0-9]{{5}}{_H}+)?{_CAP}(?:{_H}+(?:{_PARTICLE}{_H}+)*{_CAP}){{0,3}}"
_ADDRESS = rf"[0-9]{{1,5}}(?:{_H}+(?i:bis|ter))?{_H}+{_STREET_TYPE}{_H}+{_STREET_NAME}(?:,{_H}*{_CITY}|{_H}+[0-9]{{5}}{_H}+{_CITY})?"
_PATTERNS = (
    ("EMP", re.compile(rf"(?<!\w){_EMP_LABEL}\b{_SEP}(?P<value>{_CODE})(?![\w/-])")),
    ("REF", re.compile(rf"(?<!\w){_REF_LABEL}\b{_SEP}(?P<value>{_CODE})(?![\w/-])")),
    # A payment description can be a public amount; require a mixed code.
    ("REF", re.compile(rf"(?<!\w){_LIB_LABEL}\b{_SEP}(?P<value>(?=[A-Za-z0-9._/-]*[A-Za-z]){_CODE})(?![\w/-])")),
    ("NIR", re.compile(rf"(?<!\w){_NIR_LABEL}\b{_SEP}(?P<value>{_NIR})(?![0-9])")),
    ("DOB", re.compile(rf"(?<!\w){_DOB_LABEL}\b{_SEP}(?P<value>{_DATE})(?![0-9])")),
    ("ADR", re.compile(rf"(?<!\w)(?P<value>{_ADDRESS})(?!\w)")),
)


def business_candidates(text: str) -> list[Detection]:
    """Only capture values, never the field label; preserve original offsets."""
    analysis_response(text, [])
    hits = set()
    for kind, pattern in _PATTERNS:
        for match in pattern.finditer(text):
            start, end = match.span("value")
            # Very short numeric references are often public section numbers.
            if kind in {"REF", "EMP"}:
                value = text[start:end]
                if len(value) < 3 or re.fullmatch(r"[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{4}", value):
                    continue
                if kind == "REF" and _PUBLIC_REF.fullmatch(value):
                    continue
            hits.add(Detection(start, end, kind, "presidio-business-fr"))
    result = sorted(hits, key=lambda hit: (hit.start, -hit.end, hit.kind))
    analysis_response(text, result)
    return result


class FrenchBusinessRules:
    """Shipped business detector: the regexes above, with no NLP pipeline.

    Presidio only wrapped business_candidates and loaded spaCy for nothing the
    rules use. The detector name stays stable for the review protocol.
    """

    def detect(self, text: str) -> list[Detection]:
        return business_candidates(text)


def create_business_recognizer():
    """Register local deterministic rules as an actual Presidio recognizer."""
    from presidio_analyzer import EntityRecognizer, RecognizerResult

    class FrenchBusinessRecognizer(EntityRecognizer):
        def __init__(self):
            super().__init__(
                supported_entities=list(KINDS),
                supported_language="fr",
                name="PlivoileFrenchBusinessRecognizer",
            )

        def load(self):
            pass

        def analyze(self, text, entities, nlp_artifacts=None):
            return [
                RecognizerResult(
                    entity_type=hit.kind, start=hit.start, end=hit.end,
                    score=0.5,
                )
                for hit in business_candidates(text) if hit.kind in entities
            ]

    return FrenchBusinessRecognizer()


class PresidioBusinessDetector:
    """Independent registry; reuse the already loaded local NLP engine.

    Analyzer scores are heuristic, not confidence probabilities. The adapter
    deliberately does not expose them as calibrated confidence.
    """

    def __init__(self, local_nlp_engine):
        from presidio_analyzer import AnalyzerEngine, RecognizerRegistry

        registry = RecognizerRegistry(supported_languages=["fr"])
        registry.add_recognizer(create_business_recognizer())
        self._analyzer = AnalyzerEngine(
            registry=registry, nlp_engine=local_nlp_engine,
            supported_languages=["fr"], log_decision_process=False,
        )

    def detect(self, text: str) -> list[Detection]:
        analysis_response(text, [])
        if not text:
            return []
        results = self._analyzer.analyze(
            text=text, language="fr", entities=list(KINDS),
            score_threshold=0.0, return_decision_process=False,
        )
        hits = []
        for result in results:
            if result.entity_type not in KINDS:
                raise ValueError("Unexpected business recognizer category.")
            hits.append(Detection(
                result.start, result.end, result.entity_type,
                "presidio-business-fr",
            ))
        analysis_response(text, hits)
        return sorted(hits, key=lambda hit: (hit.start, -hit.end, hit.kind))
