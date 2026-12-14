"""Versioned, entirely synthetic French occurrence-level benchmark."""

from dataclasses import dataclass

CORPUS_VERSION = "fr-synthetic-v1"


@dataclass(frozen=True, slots=True)
class Case:
    id: str
    split: str
    difficulty: str
    domain: str
    text: str
    expected: tuple[tuple[int, int, str], ...]


def case(id, split, difficulty, domain, *segments: str | tuple[str, str]) -> Case:
    """Build exact code-point annotations from literal and (kind, value) segments."""
    text = ""
    expected = []
    for segment in segments:
        if isinstance(segment, str):
            text += segment
        else:
            kind, value = segment
            if not value:
                raise ValueError("Empty annotation.")
            expected.append((len(text), len(text) + len(value), kind))
            text += value
    return Case(id, split, difficulty, domain, text, tuple(expected))


def corpus() -> tuple[Case, ...]:
    # Names and identifiers are invented examples, not verified legal identifiers.
    # Addresses, domains and banking examples are deliberately fictional.
    return (
        case("d01", "dev", "easy", "contact", "Courriel : ", ("EMAIL", "lea@example.invalid")),
        case("d02", "dev", "easy", "contact", "Téléphone : ", ("TEL", "01 00 00 00 00")),
        case("d03", "dev", "easy", "legal", "SIREN : ", ("SIREN", "123 456 789")),
        case("d04", "dev", "easy", "legal", "SIRET : ", ("SIRET", "123 456 789 00001")),
        case("d05", "dev", "easy", "legal", ("ORG", "Orme Fictif SAS"), " a signé."),
        case("d06", "dev", "easy", "audit", "Mandat de Mme ", ("PER", "Léa Martin")),
        case("d07", "dev", "easy", "banking", "IBAN : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 000")),
        case("d08", "dev", "easy", "legal", "TVA : ", ("TVA", "FR00 123456789")),
        case("d09", "dev", "medium", "audit", "Le rapport a été signé par ", ("PER", "Léa Martin"), "."),
        case("d10", "dev", "medium", "legal", "Siège : ", ("ADR", "12 rue des Lilas, Ville Fictive"), "."),
        case("d11", "dev", "medium", "accounting", "Le client ", ("ORG", "Atelier Horizon Fictif"), " règle la facture."),
        case("d12", "dev", "medium", "contact", "📄 Mme ", ("PER", "Léa Martin"), " — ", ("EMAIL", "lea@example.invalid")),
        case("d13", "dev", "medium", "banking", "VIR SEPA ", ("ORG", "Orme Fictif"), " FACT ", ("REF", "FA-2026-001")),
        case("d14", "dev", "medium", "payroll", "Matricule salarié : ", ("EMP", "SAL-0087"), " ; salaire brut 2 300 EUR."),
        case("d15", "dev", "medium", "legal", ("ORG", "Orme Fictif SAS"), " / ", ("ORG", "Orme Fictif SAS")),
        case("d16", "dev", "hard", "audit", "Mme ", ("PER", "E\u0301lodie Martin"), " et ", ("PER", "Élodie Martin"), " sont citées."),
        case("d17", "dev", "hard", "ocr", "Contact OCR : ", ("EMAIL", "lea @ example . invalid")),
        case("d18", "dev", "hard", "legal", "Identifiant : ", ("SIRET", "123\u202f456\u202f789\u202f00001"), " / ", ("SIREN", "123\u00a0456\u00a0789")),
        case("d19", "dev", "hard", "accounting", "411000 | ", ("ORG", "ATELIER HORIZON FICTIF"), " | 1 200,50 EUR"),
        case("d20", "dev", "hard", "banking", "Bénéficiaire : ", ("PER", "L. Martin"), " | ", ("TEL", "+33 (0)1 00 00 00 00")),
        case("d21", "dev", "hard", "legal", "Client : ", ("ORG", "Groupe des Ormes Fictifs"), " / dossier ", ("REF", "CAC-2026-009")),
        case("d22", "dev", "medium", "negative", "Total débit : 2 500 000 EUR ; date de clôture : 31/12/2026."),
        case("d23", "dev", "hard", "negative", "Référence de test publique : 987654321 (sans identité associée)."),
        case("d24", "dev", "easy", "negative", "Le rapport contient un tableau et une conclusion."),
        case("h01", "holdout", "easy", "contact", "Écrire à ", ("EMAIL", "facturation+test@example.invalid"), "."),
        case("h02", "holdout", "easy", "contact", "Standard : ", ("TEL", "+33-1-00-00-00-00")),
        case("h03", "holdout", "easy", "legal", "Immatriculation ", ("SIREN", "234567890")),
        case("h04", "holdout", "easy", "legal", "Établissement ", ("SIRET", "23456789000002")),
        case("h05", "holdout", "easy", "legal", ("ORG", "Cèdre Imaginaire SARL"), " : statuts."),
        case("h06", "holdout", "easy", "audit", "Monsieur ", ("PER", "Noé Bernard"), " a répondu."),
        case("h07", "holdout", "easy", "banking", "Compte de test ", ("IBAN", "FR00 1111 1111 1111 1111 1111 111"), "."),
        case("h08", "holdout", "easy", "legal", "Numéro TVA ", ("TVA", "FR 00 234567890")),
        case("h09", "holdout", "medium", "audit", "Visa : ", ("PER", "Noé Bernard"), " ; contrôlé par ", ("PER", "Inès Roussel"), "."),
        case("h10", "holdout", "medium", "legal", "Adresse de facturation : ", ("ADR", "8 avenue des Nuages, Commune Imaginaire"), "."),
        case("h11", "holdout", "medium", "accounting", "Fournisseur ", ("ORG", "Maison Azur Imaginaire"), " : 450 EUR."),
        case("h12", "holdout", "medium", "contact", "🧾 Contact ", ("EMAIL", "noe@example.invalid"), " ; rappel à ", ("EMAIL", "noe@example.invalid")),
        case("h13", "holdout", "medium", "banking", "PRLV ", ("ORG", "Cèdre Imaginaire"), " | facture ", ("REF", "INV-X-704")),
        case("h14", "holdout", "medium", "payroll", "Salarié ", ("PER", "Inès Roussel"), " ; identifiant ", ("EMP", "EMP-X42")),
        case("h15", "holdout", "medium", "legal", "Mme ", ("PER", "Inès Roussel"), " représente ", ("ORG", "Cèdre Imaginaire SARL"), "."),
        case("h16", "holdout", "hard", "ocr", "Scan : Mme ", ("PER", "Inès Roussel"), " ; ", ("TEL", "01.00.00.00.00")),
        case("h17", "holdout", "hard", "ocr", "Courriel lu : ", ("EMAIL", "noe@\nexample.invalid")),
        case("h18", "holdout", "hard", "legal", "SIRET : ", ("SIRET", "234\u00a0567\u00a0890\u00a000002"), " ; TVA : ", ("TVA", "FR\u202f00\u202f234567890")),
        case("h19", "holdout", "hard", "accounting", "401\t", ("ORG", "MAISON AZUR IMAGINAIRE"), "\t", ("REF", "AV-X-004"), "\t-80,00"),
        case("h20", "holdout", "hard", "banking", "Mandat SEPA ", ("REF", "RUM-X-849"), " ; compte ", ("IBAN", "DE00 0000 0000 0000 0000 00")),
        case("h21", "holdout", "hard", "audit", "Commissaire : ", ("PER", "N. Bernard"), " / cabinet ", ("ORG", "Les Cèdres Imaginaires"), " / ", ("ADR", "8 av. des Nuages")),
        case("h22", "holdout", "medium", "negative", "Débit : 100 000 ; crédit : 100 000 ; solde nul."),
        case("h23", "holdout", "hard", "negative", "Code de produit public fictif 246802468 ; compte comptable 401000."),
        case("h24", "holdout", "easy", "negative", "Aucune donnée d'identité dans cette note de méthode."),
    )
