"""Separately authored synthetic extension B; previous corpora unchanged."""
import argparse
import json

from .benchmark import benchmark
from .benchmark_corpus import case
from .detection import FrenchRules

CORPUS_VERSION = "fr-synthetic-v2-extension-b"


def corpus():
    return (
        case("eb-d01", "dev", "hard", "general", "Le parapheur attend la signature de ", ("PER", "Anaïs Pluiedor"), " ; retour à ", ("EMAIL", "parapheur-c@example.invalid"), "."),
        case("eb-d02", "dev", "medium", "general", "En cas d'absence, joindre ", ("PER", "Milo Sablelune"), " au ", ("TEL", "06 00 00 00 00"), "."),
        case("eb-d03", "dev", "expert", "accounting", "Journal OD : compte 467000 | tiers ", ("ORG", "Manufacture des Comètes Fictive"), " | pièce ", ("REF", "OD-C-511"), " | 219,40 EUR."),
        case("eb-d04", "dev", "hard", "accounting", "L'avoir de ", ("ORG", "Papeterie du Ciel Inventée"), " annule la pièce ", ("REF", "AV-C-720"), ". Le taux de TVA reste 20 %."),
        case("eb-d05", "dev", "hard", "audit", "Visa de ", ("PER", "A. Pluiedor"), " sur la note ", ("REF", "REV-C-014"), " ; anomalie de 32 EUR non significative."),
        case("eb-d06", "dev", "expert", "audit", "Confirmer l'existence du stock au ", ("ADR", "9 allée des Comètes, Bourg Fictif"), " auprès de ", ("PER", "Milo Sablelune"), ". Réponse attendue mardi."),
        case("eb-d07", "dev", "hard", "legal", "Registre fictif — ", ("ORG", "Manufacture des Comètes Fictive"), " ; SIREN ", ("SIREN", "000 000 031"), " ; TVA intracommunautaire ", ("TVA", "FR00 000000031"), "."),
        case("eb-d08", "dev", "medium", "legal", "L'établissement secondaire identifié par ", ("SIRET", "00000003100001"), " est domicilié au ", ("ADR", "3 quai du Mirage, Bourg Fictif"), "."),
        case("eb-d09", "dev", "expert", "payroll", "Simulation de paie : ", ("PER", "Anaïs Pluiedor"), " née le ", ("DOB", "12 février 1990"), " ; NIR fictif ", ("NIR", "0 00 00 00 000 031 00"), "."),
        case("eb-d10", "dev", "easy", "payroll", "Matricule de la salariée : ", ("EMP", "RH-C-301"), " ; heures contractuelles : 35."),
        case("eb-d11", "dev", "medium", "banking", "Compte bénéficiaire de test ", ("IBAN", "FR00 0000 0000 0000 0000 0000 031"), " ; virement de 270 EUR."),
        case("eb-d12", "dev", "hard", "banking", "Prélèvement de ", ("ORG", "Papeterie du Ciel Inventée"), " sous mandat ", ("REF", "RUM-C-82"), " ; solde disponible 960 EUR."),
        case("eb-d13", "dev", "expert", "ocr", "MATRlCULE : ", ("EMP", "RH-C-3O1"), "\nC0ntact : ", ("EMAIL", "parapheur-c @ example.invalid"), "\nTOTAL 270,00"),
        case("eb-d14", "dev", "hard", "ocr", "DESTINATAIRE ", ("PER", "ANAÏS PLUlEDOR"), "\nTél ", ("TEL", "06.00.00.00.0O"), " ; FIN DE PAGE"),
        case("eb-d15", "dev", "medium", "negative", "Le compte 467000 est un compte général. TVA à 20 %, provision de 350 EUR au 31/12/2026."),
        case("eb-d16", "dev", "hard", "negative", "Chapitre 7 : les taux de marge s'apprécient par secteur. Un exemple public cite Lyon sans identifier de personne."),
        case("eb-h01", "holdout", "expert", "general", "Courrier à remettre à ", ("PER", "Inès Aurorevent"), ", actuellement à ", ("LOC", "Toulouse"), " ; copie à ", ("EMAIL", "pli-d@example.invalid"), "."),
        case("eb-h02", "holdout", "medium", "general", "Téléphoner à ", ("PER", "Noé Roséeciel"), " au ", ("TEL", "+33 7 00 00 00 00"), " avant la réunion."),
        case("eb-h03", "holdout", "hard", "accounting", "Ligne de lettrage : 401000 / ", ("ORG", "Fabrique des Éclipses Inventée"), " / ", ("REF", "ECR-D-44"), " / 84,50 EUR."),
        case("eb-h04", "holdout", "expert", "accounting", "La pièce ", ("REF", "FC-D-905"), " de ", ("ORG", "Maison du Givre Fictive"), " est enregistrée deux fois : ", ("REF", "FC-D-905"), " ; corriger le doublon."),
        case("eb-h05", "holdout", "expert", "audit", "La confirmation adressée à ", ("PER", "Noé Roséeciel"), " via ", ("EMAIL", "pli-d@example.invalid"), " est annexée au dossier ", ("REF", "AUD-D-240"), "."),
        case("eb-h06", "holdout", "hard", "audit", "Le contrôle physique a eu lieu au ", ("ADR", "22 chemin des Aurores, Hameau Imaginaire"), " ; visa : ", ("PER", "I. Aurorevent"), "."),
        case("eb-h07", "holdout", "medium", "legal", "SIRET du siège : ", ("SIRET", "00000004100002"), " ; société ", ("ORG", "Maison du Givre Fictive"), "."),
        case("eb-h08", "holdout", "expert", "legal", "Pour ", ("ORG", "Fabrique des Éclipses Inventée"), ", le SIREN ", ("SIREN", "000 000 041"), " et la TVA ", ("TVA", "FR00 000000041"), " sont des identifiants fictifs."),
        case("eb-h09", "holdout", "hard", "payroll", "Fiche RH de ", ("PER", "Inès Aurorevent"), " : matricule ", ("EMP", "COLL-D-92"), " ; née le ", ("DOB", "03/11/1994"), "."),
        case("eb-h10", "holdout", "expert", "payroll", "Identifiant social de simulation ", ("NIR", "0 00 00 00 000 041 00"), " ; domicile ", ("ADR", "8 impasse des Éclipses, Hameau Imaginaire"), " ; congés acquis 12 jours."),
        case("eb-h11", "holdout", "medium", "banking", "IBAN fictif destinataire ", ("IBAN", "BE00 0000 0000 0041"), " ; transfert de 185 EUR."),
        case("eb-h12", "holdout", "hard", "banking", "Virement reçu de ", ("ORG", "Maison du Givre Fictive"), " ; référence ", ("REF", "VIR-D-72"), " ; compte ", ("IBAN", "FR00 0000 0000 0000 0000 0000 041"), "."),
        case("eb-h13", "holdout", "expert", "ocr", "N0M : ", ("PER", "N0É ROSÉECIEL"), "\nC0URRIEL : ", ("EMAIL", "pli-d@\nexample.invalid"), "\nPAGE 2"),
        case("eb-h14", "holdout", "hard", "ocr", "SIREN : ", ("SIREN", "000 000 04I"), " / Ad resse : ", ("ADR", "8 impasse des É clip ses,\nHameau Imaginaire"), "."),
        case("eb-h15", "holdout", "medium", "negative", "Résultat d'exploitation 2 100 EUR ; échéance le 15/01/2027 ; TVA 5,5 %."),
        case("eb-h16", "holdout", "expert", "negative", "L'article 18 du manuel présente un tableau public de numéros de comptes 401000 et 512000. Toulouse sert d'exemple géographique sans lien personnel."),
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
