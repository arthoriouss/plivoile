"""PPB v2 pilot: authored synthetic scenarios and separate robustness suites.

No client data, random generation or external resources are used.
"""

import unicodedata

from .benchmark_corpus import Case, case

CORPUS_VERSION = "fr-synthetic-v2-pilot"
SUITES = ("core", "unicode", "uppercase", "spacing", "long-context")


def core_cases() -> tuple[Case, ...]:
    return (
        # Development: general correspondence and contact information.
        case("v2-d01", "dev", "easy", "general", "Bonjour, merci de joindre ", ("PER", "Maëlle Duvallon"), " à ", ("EMAIL", "maelle.duvallon@example.invalid"), "."),
        case("v2-d02", "dev", "medium", "general", "Le colis de ", ("PER", "Samir El-Nuage"), " doit parvenir au ", ("ADR", "17 rue des Étoiles, Bourg Imaginaire"), "."),
        case("v2-d03", "dev", "hard", "general", "Message interne : ", ("PER", "M. Duvallon"), " sera à ", ("LOC", "Lyon"), " demain. Appeler au ", ("TEL", "06 00 00 00 00"), " si besoin."),
        case("v2-d04", "dev", "expert", "general", "Compte rendu de la réunion :\n", ("PER", "Maëlle Duvallon"), " demande une nouvelle copie du dossier ", ("REF", "DOS-AZ-072"), ".\nLa copie précédente était adressée à ", ("EMAIL", "maelle.duvallon@example.invalid"), ".\nMerci de confirmer la réception à ", ("PER", "Maëlle Duvallon"), "."),
        # Legal: identification, correspondence and contractual wording.
        case("v2-d05", "dev", "easy", "legal", ("ORG", "Atelier du Nuage Inventé SAS"), ", SIREN ", ("SIREN", "000 000 001"), ", est désignée comme le prestataire."),
        case("v2-d06", "dev", "medium", "legal", "Entre les soussignés : ", ("ORG", "Les Jardins du Songe"), " et ", ("PER", "Anaïs Bel-Orme"), ", agissant en qualité de mandataire."),
        case("v2-d07", "dev", "hard", "legal", "Établissement secondaire : ", ("SIRET", "000\u202f000\u202f001\u202f00002"), " ; TVA intracommunautaire ", ("TVA", "FR00 000000001"), ". Le siège est au ", ("ADR", "2 impasse du Rêve, Bourg Imaginaire"), "."),
        case("v2-d08", "dev", "expert", "legal", "Article 1 — Parties\nLa convention est conclue avec ", ("ORG", "Les Jardins du Songe"), ".\nArticle 2 — Notifications\nLes notifications seront envoyées à ", ("PER", "Anaïs Bel-Orme"), " via ", ("EMAIL", "notices@example.invalid"), ".\nArticle 3 — Référence interne ", ("REF", "CONV-X-118"), ". Les obligations restent inchangées."),
        # Audit.
        case("v2-d09", "dev", "easy", "audit", "Mandat signé par Mme ", ("PER", "Nora Clairval"), "."),
        case("v2-d10", "dev", "medium", "audit", "La direction de ", ("ORG", "Fonderie du Ciel Inventé"), " a transmis les confirmations externes à ", ("PER", "Nora Clairval"), "."),
        case("v2-d11", "dev", "hard", "audit", "Feuille de travail ", ("REF", "AUD-C-17"), " | préparé par ", ("PER", "N. Clairval"), " | revu par ", ("PER", "Hugo Desbrumes"), " | seuil 12 000 EUR."),
        case("v2-d12", "dev", "expert", "audit", "Note de synthèse — exercice fictif\nLes travaux sur les immobilisations sont terminés. La circularisation de ", ("ORG", "Fonderie du Ciel Inventé"), " reste ouverte.\n", ("PER", "Hugo Desbrumes"), " a demandé une relance au contact ", ("EMAIL", "audit-contact@example.invalid"), ".\nLe seuil de signification est de 45 000 EUR. Le dossier ", ("REF", "AUD-C-17"), " doit être revu."),
        # Accounting and tabular text.
        case("v2-d13", "dev", "easy", "accounting", "411000 | ", ("ORG", "Moulin Imaginaire SARL"), " | 1 800,00 EUR"),
        case("v2-d14", "dev", "medium", "accounting", "Facture ", ("REF", "FAC-X-018"), " reçue de ", ("ORG", "Moulin Imaginaire"), " ; échéance le 15/01/2027."),
        case("v2-d15", "dev", "hard", "accounting", "Journal;Compte;Tiers;Pièce;Débit;Crédit\nAC;401000;", ("ORG", "MOULIN IMAGINAIRE"), ";", ("REF", "AC-X018"), ";0;1800\nAC;607000;;", ("REF", "AC-X018"), ";1800;0"),
        case("v2-d16", "dev", "expert", "accounting", "Balance auxiliaire\nCompte 411000 : ", ("ORG", "Moulin Imaginaire"), "\nAncien solde : 1 000,00\nEncaissement affecté à ", ("REF", "FAC-X-018"), " : 500,00\nCommentaire : ", ("PER", "Ilyes Ventclair"), " confirme le lettrage.\nSolde : 500,00."),
        # Banking.
        case("v2-d17", "dev", "easy", "banking", "IBAN de simulation : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 001"), "."),
        case("v2-d18", "dev", "medium", "banking", "Virement reçu de ", ("ORG", "Coopérative des Nuages"), " ; libellé ", ("REF", "VIR-X-019"), " ; 950 EUR."),
        case("v2-d19", "dev", "hard", "banking", "Bénéficiaire ", ("PER", "Ilyes Ventclair"), " — compte étranger ", ("IBAN", "BE00 0000 0000 0000"), " — motif ", ("REF", "SEPA-X-77"), "."),
        case("v2-d20", "dev", "expert", "banking", "Rapprochement bancaire\nLe règlement de ", ("ORG", "Coopérative des Nuages"), " apparaît deux fois. Vérifier le mandat ", ("REF", "RUM-X-200"), ".\nCompte destinataire ", ("IBAN", "FR00 0000 0000 0000 0000 0000 002"), ".\nLes montants 1 050,00 et 1 050,00 sont identiques ; aucun virement supplémentaire n'est demandé."),
        # Payroll; deliberately invalid synthetic personal identifiers.
        case("v2-d21", "dev", "easy", "payroll", "Matricule de paie : ", ("EMP", "PAIE-X-011"), " ; salarié ", ("PER", "Élise Brumelune"), "."),
        case("v2-d22", "dev", "medium", "payroll", ("PER", "Élise"), " est née le ", ("DOB", "04/05/1990"), " selon la fiche fictive de ", ("PER", "Élise Brumelune"), "."),
        case("v2-d23", "dev", "hard", "payroll", "Dossier de simulation : NIR ", ("NIR", "0 00 00 00 000 000 00"), " / matricule ", ("EMP", "PAIE-X-011"), " / brut 2 300 EUR."),
        case("v2-d24", "dev", "expert", "payroll", "Extrait du registre de simulation\nSalariée : ", ("PER", "Élise Brumelune"), "\nNaissance : ", ("DOB", "4 mai 1990"), "\nAdresse : ", ("ADR", "9 rue des Aurores, Bourg Imaginaire"), "\nMatricule : ", ("EMP", "PAIE-X-011"), "\nCongés restants : 8 jours. Période : décembre 2026."),
        # OCR-like corruptions, not images or actual OCR execution.
        case("v2-d25", "dev", "easy", "ocr", "SCAN — contact : ", ("EMAIL", "scan@example.invalid"), " ; page 2."),
        case("v2-d26", "dev", "medium", "ocr", "Nom lu : ", ("PER", "Anaïs Bel-\nOrme"), " ; téléphone ", ("TEL", "06.00.00.00.00"), "."),
        case("v2-d27", "dev", "hard", "ocr", "SI REN : ", ("SIREN", "000 000 00I"), " ; courriel : ", ("EMAIL", "scan @ example . invalid"), "."),
        case("v2-d28", "dev", "expert", "ocr", "Entête scanné\n", ("ORG", "M0ulin Imaginaire S A R L"), "\nAdresse : ", ("ADR", "9 rue des Aur0res,\nBourg Imaginaire"), "\nRéf. : ", ("REF", "FAC-X-O18"), "\nTotal : 1 800,00 EUR."),
        # Negative controls: explicit benchmark policy preserves public facts.
        case("v2-d29", "dev", "easy", "negative", "Total HT : 100 EUR ; TVA : 20 % ; total TTC : 120 EUR."),
        case("v2-d30", "dev", "medium", "negative", "La clôture est prévue le 31/12/2026. Le compte général 411000 est débiteur."),
        case("v2-d31", "dev", "hard", "negative", "Le code de catalogue public 123456789 identifie uniquement un produit générique de test."),
        case("v2-d32", "dev", "expert", "negative", "Note méthodologique publique\nLa TVA est calculée sur la base imposable. Les comptes 401000 et 411000 sont rapprochés. Paris figure dans un exemple géographique public, sans personne ni dossier associé. La date de publication est le 14/12/2026."),
        # Public holdout: separately written scenarios and different fictional identities.
        case("v2-h01", "holdout", "easy", "general", "Pour toute question, écrire à ", ("EMAIL", "accueil.lilas@example.invalid"), " ou appeler le ", ("TEL", "01 00 00 00 00"), "."),
        case("v2-h02", "holdout", "medium", "general", ("PER", "Dalia Montétoile"), " récupérera le pli à ", ("ADR", "28 allée des Comètes, Cité Inventée"), "."),
        case("v2-h03", "holdout", "hard", "general", "À l'attention de ", ("PER", "MONTÉTOILE Dalia"), " ; lieu de rendez-vous privé : ", ("LOC", "Strasbourg"), " ; dossier ", ("REF", "RDV-Z-507"), "."),
        case("v2-h04", "holdout", "expert", "general", "Objet : remise du dossier\n", ("PER", "Sacha Rive-de-Lune"), " a laissé un message. L'adresse ", ("EMAIL", "sacha.rive@example.invalid"), " est à utiliser uniquement pour le dossier ", ("REF", "RDV-Z-507"), ".\nLa réponse ne doit pas être transmise au standard. Rappeler ", ("PER", "Sacha Rive-de-Lune"), " après validation."),
        case("v2-h05", "holdout", "easy", "legal", "RCS fictif : ", ("SIREN", "000000003"), " — ", ("ORG", "Papeterie du Songe Inventé EURL"), "."),
        case("v2-h06", "holdout", "medium", "legal", "La clause est acceptée pour le compte de ", ("ORG", "Alliance des Comètes"), " par ", ("PER", "Dalia Montétoile"), "."),
        case("v2-h07", "holdout", "hard", "legal", "Immatriculation établissement ", ("SIRET", "000\u00a0000\u00a0003\u00a000004"), " ; TVA ", ("TVA", "FR\u202f00\u202f000000003"), " ; domicile élu ", ("ADR", "28 allée des Comètes, Cité Inventée"), "."),
        case("v2-h08", "holdout", "expert", "legal", "Avenant à la convention ", ("REF", "AV-Z-305"), "\nLe cocontractant ", ("ORG", "Alliance des Comètes"), " conserve son représentant ", ("PER", "Sacha Rive-de-Lune"), ".\nToute notification est faite au ", ("ADR", "4 passage des Astres, Cité Inventée"), ". Le reste du contrat demeure applicable."),
        case("v2-h09", "holdout", "easy", "audit", "Confirmation reçue de Monsieur ", ("PER", "Bastien Fleurorage"), "."),
        case("v2-h10", "holdout", "medium", "audit", "Les justificatifs de ", ("ORG", "Fabrique des Aurores Imaginaires"), " ont été rapprochés par ", ("PER", "Yasmine Dorsillage"), "."),
        case("v2-h11", "holdout", "hard", "audit", "Visa préparateur : ", ("PER", "B. Fleurorage"), " / revue : ", ("PER", "Y. Dorsillage"), " / WP ", ("REF", "CYCLE-Z-83"), " / risque modéré."),
        case("v2-h12", "holdout", "expert", "audit", "Revue analytique — cycle ventes\nUne variation de 8 % est observée. La société ", ("ORG", "Fabrique des Aurores Imaginaires"), " explique l'écart par le calendrier des livraisons.\nLe point reste à documenter dans ", ("REF", "CYCLE-Z-83"), ". Le responsable ", ("PER", "Bastien Fleurorage"), " a demandé un complément à ", ("EMAIL", "pieces-z@example.invalid"), "."),
        case("v2-h13", "holdout", "easy", "accounting", "401000 : ", ("ORG", "Bureau des Astres Fictifs SCI"), " ; crédit 320,00 EUR."),
        case("v2-h14", "holdout", "medium", "accounting", "Avoir ", ("REF", "AVOIR-Z-040"), " imputé sur le fournisseur ", ("ORG", "Bureau des Astres Fictifs"), "."),
        case("v2-h15", "holdout", "hard", "accounting", "VT\t707000\t", ("ORG", "BUREAU DES ASTRES FICTIFS"), "\t", ("REF", "VT-Z-040"), "\t0\t450\nVT\t411000\t", ("ORG", "BUREAU DES ASTRES FICTIFS"), "\t", ("REF", "VT-Z-040"), "\t450\t0"),
        case("v2-h16", "holdout", "expert", "accounting", "Extrait grand livre auxiliaire\nTiers : ", ("ORG", "Bureau des Astres Fictifs"), "\nPièce ", ("REF", "AVOIR-Z-040"), " : -320,00\nRèglement : 0,00\nObservation de ", ("PER", "Yasmine Dorsillage"), " : la pièce doit être rattachée à l'exercice précédent.\nSolde à vérifier."),
        case("v2-h17", "holdout", "easy", "banking", "Compte de simulation ", ("IBAN", "FR00 0000 0000 0000 0000 0000 003"), " ; solde 80 EUR."),
        case("v2-h18", "holdout", "medium", "banking", "Prélèvement de ", ("ORG", "Mutuelle des Comètes Inventées"), " ; référence ", ("REF", "PRLV-Z-509"), "."),
        case("v2-h19", "holdout", "hard", "banking", "Ordonnateur ", ("PER", "Bastien Fleurorage"), " ; compte ", ("IBAN", "LU00 0000 0000 0000 0000"), " ; justificatif ", ("REF", "JUST-Z-29"), "."),
        case("v2-h20", "holdout", "expert", "banking", "Avis de crédit\nMontant : 780,00 EUR\nOrigine : ", ("ORG", "Mutuelle des Comètes Inventées"), "\nMandat ", ("REF", "RUM-Z-820"), "\nIBAN bénéficiaire ", ("IBAN", "FR00 0000 0000 0000 0000 0000 004"), "\nContact de contrôle : ", ("TEL", "+33 1 00 00 00 00"), "."),
        case("v2-h21", "holdout", "easy", "payroll", "Salarié : ", ("PER", "Jules Rosedune"), " ; matricule ", ("EMP", "RH-Z-920"), "."),
        case("v2-h22", "holdout", "medium", "payroll", "La fiche individuelle de ", ("PER", "Jules Rosedune"), " mentionne une naissance le ", ("DOB", "12 février 1988"), "."),
        case("v2-h23", "holdout", "hard", "payroll", "Identité de simulation : ", ("NIR", "0 00 00 00 000 001 00"), " ; code salarié ", ("EMP", "RH-Z-920"), " ; retenue 80,00 EUR."),
        case("v2-h24", "holdout", "expert", "payroll", "Bulletin fictif — données d'identification\nNom : ", ("PER", "Jules Rosedune"), "\nDate de naissance : ", ("DOB", "12/02/1988"), "\nAdresse personnelle : ", ("ADR", "6 chemin des Éclipses, Cité Inventée"), "\nCode interne : ", ("EMP", "RH-Z-920"), "\nNet à payer : 1 800 EUR. Période : novembre 2026."),
        case("v2-h25", "holdout", "easy", "ocr", "Page numérisée — email : ", ("EMAIL", "reception-z@example.invalid"), "."),
        case("v2-h26", "holdout", "medium", "ocr", "Destinataire : ", ("PER", "Sacha Rive-de-\nLune"), " / tél. ", ("TEL", "01-00-00-00-00"), "."),
        case("v2-h27", "holdout", "hard", "ocr", "Numéro SIRET lu : ", ("SIRET", "000 000 003 0000A"), " ; contact ", ("EMAIL", "reception-z@\nexample.invalid"), "."),
        case("v2-h28", "holdout", "expert", "ocr", "Scan — avis\nFournisseur : ", ("ORG", "Bure au des Astres Fictifs"), "\nAdresse : ", ("ADR", "6 che min des Éclipses,\nCité Inventée"), "\nPièce : ", ("REF", "AV0IR-Z-040"), "\nLe montant de 320,00 EUR reste à confirmer."),
        case("v2-h29", "holdout", "easy", "negative", "Quantité : 15 ; prix unitaire : 10 EUR ; total : 150 EUR."),
        case("v2-h30", "holdout", "medium", "negative", "Le taux normal de TVA est utilisé dans cette simulation. Date d'arrêté : 30/11/2026."),
        case("v2-h31", "holdout", "hard", "negative", "Le numéro public de catalogue 246802468 sert à décrire un article standard, pas un tiers."),
        case("v2-h32", "holdout", "expert", "negative", "Extrait d'un manuel public\nStrasbourg est citée comme exemple géographique sans lien avec un individu. Les écritures des comptes 607000 et 707000 doivent être équilibrées. La référence à l'article 12 et la date 01/01/2027 ne désignent aucun dossier privé."),
    )


_CONTEXT = (
    "Les procédures de contrôle sont décrites dans cette note. "
    "Les montants sont présentés en euros et les écarts sont rapprochés. "
    "La conclusion est documentée après la revue des justificatifs.\n"
)


def _variant(sample: Case, suite: str) -> Case:
    """Transform literal and annotated segments, rebuilding all offsets."""
    prefix = suffix = ""
    if suite == "unicode":
        transform = lambda value: unicodedata.normalize("NFD", value)
        prefix = "🧾\n"
    elif suite == "uppercase":
        transform = str.upper
    elif suite == "spacing":
        transform = lambda value: value.replace(" ", "\u202f")
    elif suite == "long-context":
        transform = lambda value: value
        prefix = _CONTEXT * 12 + "\n"
        suffix = "\n" + _CONTEXT * 12
    else:
        raise ValueError("Unknown robustness suite.")
    segments = [prefix]
    cursor = 0
    for start, end, kind in sample.expected:
        segments.extend((transform(sample.text[cursor:start]),
                         (kind, transform(sample.text[start:end]))))
        cursor = end
    segments.extend((transform(sample.text[cursor:]), suffix))
    return case(
        f"{sample.id}:{suite}", sample.split, sample.difficulty,
        sample.domain, *segments
    )


def corpus(suite: str = "core") -> tuple[Case, ...]:
    if suite not in SUITES:
        raise ValueError("Unknown benchmark suite.")
    samples = core_cases()
    if suite == "core":
        return samples
    return tuple(_variant(sample, suite) for sample in samples)
