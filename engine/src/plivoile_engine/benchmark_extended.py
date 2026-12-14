"""Independent authored expansion; keep PPB v1 and v2-pilot frozen."""

import argparse
import json

from .benchmark import benchmark
from .benchmark_corpus import case
from .detection import FrenchRules

CORPUS_VERSION = "fr-synthetic-v2-extension-a"


def corpus():
    return (
        case("ex-d01", "dev", "medium", "general", "Le badge temporaire de ", ("PER", "Mina Clairplume"), " est disponible à l'accueil."),
        case("ex-d02", "dev", "hard", "general", "Signature électronique :\n", ("PER", "Léo Ventdune"), "\n", ("EMAIL", "leo.ventdune@example.invalid"), "\nPortable ", ("TEL", "07 00 00 00 00")),
        case("ex-d03", "dev", "expert", "general", "La livraison est reportée. Merci de prévenir ", ("PER", "Mina Clairplume"), " avant vendredi. Le pli doit être remis au ", ("ADR", "4 rue du Halo, Village Inventé"), " et non au point de collecte public."),
        case("ex-d04", "dev", "hard", "accounting", "Règlement affecté à la pièce ", ("REF", "2026/AC/715"), " ; lettrage en attente ; 450,00 EUR."),
        case("ex-d05", "dev", "expert", "accounting", "Date|Journal|Compte|Tiers|Pièce|Montant\n02/03/2026|AC|401000|", ("ORG", "Écritoire des Brumes Fictive"), "|", ("REF", "A-8901"), "|420,00\n02/03/2026|AC|607000||", ("REF", "A-8901"), "|-420,00"),
        case("ex-d06", "dev", "medium", "accounting", "Le fournisseur ", ("ORG", "Écritoire des Brumes Fictive"), " confirme un solde créditeur de 420 EUR."),
        case("ex-d07", "dev", "hard", "audit", "Réponse signée : ", ("PER", "R. Songeval"), " ; cabinet ", ("ORG", "Cabinet des Ailes Inventées"), " ; dossier ", ("REF", "CIRC-07-B"), "."),
        case("ex-d08", "dev", "expert", "audit", "Revue du cycle achats\nLe contrôle des pièces a été effectué par ", ("PER", "Roxane Songeval"), ". Un écart de 83 EUR reste à documenter pour ", ("ORG", "Écritoire des Brumes Fictive"), ". Le point sera clôturé après retour du responsable."),
        case("ex-d09", "dev", "medium", "audit", "Envoyer la confirmation à ", ("EMAIL", "confirmation-a@example.invalid"), " avant la clôture."),
        case("ex-d10", "dev", "medium", "legal", "Le mandant, ", ("PER", "Nils Rêveterre"), ", donne pouvoir à ", ("PER", "Mina Clairplume"), "."),
        case("ex-d11", "dev", "hard", "legal", ("ORG", "Les Verrières du Rêve Fictives"), "\nImmatriculation : ", ("SIRET", "000 000 011 00001"), "\nTVA : ", ("TVA", "FR00 000000011")),
        case("ex-d12", "dev", "expert", "legal", "Domiciliation de ", ("ORG", "Les Verrières du Rêve Fictives"), " au ", ("ADR", "18 route des Nuages, 00000 Village Inventé"), ". Le mandat de représentation ", ("REF", "POUV-119-A"), " prend effet au 1er avril 2026."),
        case("ex-d13", "dev", "easy", "payroll", "Identifiant du salarié : ", ("EMP", "764-AZ"), "."),
        case("ex-d14", "dev", "hard", "payroll", ("PER", "Nils Rêveterre"), ", né le ", ("DOB", "19/07/1987"), ", dispose d'un reliquat de 12 jours de congés."),
        case("ex-d15", "dev", "expert", "payroll", "Fiche de simulation RH\nN° de sécurité sociale : ", ("NIR", "0 00 00 00 000 011 00"), "\nMatricule : ", ("EMP", "764-AZ"), "\nNet imposable : 1 800 EUR."),
        case("ex-d16", "dev", "medium", "banking", "Compte à créditer : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 011"), " ; montant : 370 EUR."),
        case("ex-d17", "dev", "hard", "banking", "SEPA / ", ("ORG", "Les Verrières du Rêve Fictives"), " / ", ("REF", "RUM-A-091"), " / 370,00 EUR"),
        case("ex-d18", "dev", "expert", "banking", "Ordre de simulation signé par ", ("PER", "Nils Rêveterre"), ". Le compte émetteur ", ("IBAN", "BE00 0000 0000 0011"), " sera débité en fin de mois. Le bénéficiaire est ", ("ORG", "Écritoire des Brumes Fictive"), "."),
        case("ex-d19", "dev", "hard", "ocr", "N0m : ", ("PER", "Roxane S0ngeval"), "\nTé1 : ", ("TEL", "07.00.00.00.00"), "\nPage 1"),
        case("ex-d20", "dev", "expert", "ocr", "C0urriel : ", ("EMAIL", "confirmation-a @ example.invalid"), "\nAdresse : ", ("ADR", "4 rue du Ha lo,\nVillage Inventé"), "\nPièce ", ("REF", "A-89O1")),
        case("ex-d21", "dev", "hard", "ocr", "SIREN : ", ("SIREN", "000 000 0II"), " ; cachet illisible."),
        case("ex-d22", "dev", "medium", "negative", "Compte 606000 ; montant 64,20 EUR ; TVA 20 % ; clôture le 30/06/2026."),
        case("ex-d23", "dev", "hard", "negative", "Catalogue public : référence 567890123. Article 24 : durée de conservation de cinq ans."),
        case("ex-d24", "dev", "expert", "negative", "Le tableau de contrôle affiche des dates de facture, des pourcentages et des numéros de comptes généraux. Aucun dossier individuel n'est décrit. Marseille est citée dans un exemple public."),
        case("ex-h01", "holdout", "hard", "general", "À remettre en main propre à ", ("PER", "Soraya Briseverre"), ", qui séjourne à ", ("LOC", "Nantes"), " pour la semaine."),
        case("ex-h02", "holdout", "medium", "general", "Merci de rappeler le ", ("TEL", "+33 6 00 00 00 00"), " ou d'écrire à ", ("EMAIL", "retour-b@example.invalid"), "."),
        case("ex-h03", "holdout", "expert", "general", "Lettre confidentielle\nDestinataire : ", ("PER", "Yann Floconval"), "\n", ("ADR", "31 passage des Ailes, Hameau Fictif"), "\nLa réponse est attendue par courrier. Conserver une copie dans le dossier ", ("REF", "COUR-B-301"), "."),
        case("ex-h04", "holdout", "expert", "accounting", "Extrait du journal de banque\n512000;encaissement;540,00\n411000;", ("ORG", "Maison des Étoffes Inventées"), ";", ("REF", "BL-2026-719"), ";-540,00\nLe rapprochement reste à contrôler."),
        case("ex-h05", "holdout", "hard", "accounting", "Le bon ", ("REF", "BL-2026-719"), " correspond à l'acompte de ", ("ORG", "Maison des Étoffes Inventées"), "."),
        case("ex-h06", "holdout", "medium", "accounting", "Pour le tiers ", ("ORG", "Pépinière du Halo Imaginaire"), ", la différence de change est de 19,80 EUR."),
        case("ex-h07", "holdout", "medium", "audit", "Confirmation externe obtenue auprès de ", ("ORG", "Pépinière du Halo Imaginaire"), "."),
        case("ex-h08", "holdout", "expert", "audit", "Une anomalie a été signalée par ", ("PER", "Yann Floconval"), " dans la note ", ("REF", "WP-IMMO-B-19"), ". La relance à ", ("EMAIL", "retour-b@example.invalid"), " a été envoyée. L'écart reste inférieur au seuil."),
        case("ex-h09", "holdout", "hard", "audit", "Revu par ", ("PER", "S. Briseverre"), " ; visa du directeur ", ("PER", "Yann Floconval"), "."),
        case("ex-h10", "holdout", "hard", "legal", "SIREN du cocontractant : ", ("SIREN", "000000021"), " ; SIRET du siège : ", ("SIRET", "00000002100002"), "."),
        case("ex-h11", "holdout", "expert", "legal", "Le siège de ", ("ORG", "Pépinière du Halo Imaginaire"), " est transféré au ", ("ADR", "5 boulevard des Ailes, 00000 Hameau Fictif"), ". Numéro de TVA : ", ("TVA", "FR00 000000021"), "."),
        case("ex-h12", "holdout", "medium", "legal", "Par procuration, ", ("PER", "Soraya Briseverre"), " signe au nom de ", ("ORG", "Maison des Étoffes Inventées"), "."),
        case("ex-h13", "holdout", "expert", "payroll", "Simulation d'embauche\nNom complet : ", ("PER", "Yann Floconval"), "\nNé le ", ("DOB", "8 septembre 1992"), "\nNIR de test : ", ("NIR", "0 00 00 00 000 021 00"), "\nSalaire mensuel : 2 000 EUR."),
        case("ex-h14", "holdout", "medium", "payroll", "Le code interne du salarié ", ("EMP", "COLL-B-928"), " figure sur la fiche."),
        case("ex-h15", "holdout", "hard", "payroll", "Code RH ", ("EMP", "COLL-B-928"), " ; domicile ", ("ADR", "31 passage des Ailes, Hameau Fictif"), " ; remboursement 48 EUR."),
        case("ex-h16", "holdout", "easy", "banking", "IBAN du bénéficiaire : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 021")),
        case("ex-h17", "holdout", "expert", "banking", "Relevé de simulation\nCR 540,00 EUR / ", ("ORG", "Maison des Étoffes Inventées"), " / ", ("REF", "VIR-B-719"), "\nCompte étranger ", ("IBAN", "DE00 0000 0000 0000 0000 21"), "\nSolde : 1 020 EUR."),
        case("ex-h18", "holdout", "medium", "banking", "Prélèvement associé au mandat ", ("REF", "MDT-B-049"), " ; échéance le 5 mai."),
        case("ex-h19", "holdout", "hard", "ocr", "Tél éphone : ", ("TEL", "06 00 00 00 0O"), " ; mail ", ("EMAIL", "retour-b@\nexample.invalid")),
        case("ex-h20", "holdout", "expert", "ocr", "Le scan indique :\n", ("ORG", "Pépinière du Hal0 Imaginaire"), "\nRéférence : ", ("REF", "WP-IMM0-B-19"), "\nAdresse : ", ("ADR", "5 boulevard des Ai les,\nHameau Fictif"), "\nTotal : 48,00"),
        case("ex-h21", "holdout", "hard", "ocr", "NOM DU TIERS : ", ("PER", "S0RAYA BRISEVERRE"), " / page 7"),
        case("ex-h22", "holdout", "medium", "negative", "Les comptes 512000 et 411000 doivent être rapprochés. Le solde au 31/12/2026 est nul."),
        case("ex-h23", "holdout", "hard", "negative", "Exemple public de numéro d'article 987654321. Le prix de vente est de 20 EUR."),
        case("ex-h24", "holdout", "expert", "negative", "Dans un cours de comptabilité public, Nantes sert d'exemple géographique. Le numéro de chapitre 14 n'identifie aucun dossier. Les dates 31/03/2026 et 30/06/2026 indiquent les périodes de contrôle."),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("dev", "holdout"), default="holdout")
    args = parser.parse_args()
    report = benchmark(FrenchRules(), [c for c in corpus() if c.split == args.split],
                       corpus_version=CORPUS_VERSION)
    report.update({"split": args.split, "detector": "fr-rules"})
    print(json.dumps(report, indent=2, sort_keys=True, allow_nan=False))


if __name__ == "__main__":
    main()
