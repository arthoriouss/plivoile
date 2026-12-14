"""Separately authored synthetic extension C; previous corpora unchanged."""
import argparse
import json

from .benchmark import benchmark
from .benchmark_corpus import case
from .detection import FrenchRules

CORPUS_VERSION = "fr-synthetic-v2-extension-c"


def corpus():
    return (
        case("ec-d01", "dev", "hard", "general", "Le parapheur est confié à ", ("PER", "Maëlle Brisenuage"), " ; accusé de réception à ", ("EMAIL", "accuse-e@example.invalid"), "."),
        case("ec-d02", "dev", "medium", "general", "En l'absence de réponse de ", ("PER", "Sacha Lueurdune"), ", utiliser le standard fictif ", ("TEL", "01 00 00 00 00"), "."),
        case("ec-d03", "dev", "expert", "general", "À remettre à ", ("PER", "Maëlle Brisenuage"), " qui séjourne à ", ("LOC", "Brest"), " ; le pli est adressé au ", ("ADR", "8 sente des Nuées, Village Imaginaire"), "."),
        case("ec-d04", "dev", "expert", "accounting", "Écriture de régularisation : 471000 | ", ("ORG", "Atelier des Sillons Fictifs"), " | ", ("REF", "REG-E-082"), " | 71,60 EUR ; contrepassation demain."),
        case("ec-d05", "dev", "hard", "accounting", "L'acompte de ", ("ORG", "Comptoir des Reflets Inventé"), " est imputé à la facture ", ("REF", "FA-E-310"), " et non au compte 419100."),
        case("ec-d06", "dev", "medium", "accounting", "Le tiers ", ("ORG", "Atelier des Sillons Fictifs"), " présente un solde débiteur de 510 EUR."),
        case("ec-d07", "dev", "hard", "audit", "Revue contradictoire : ", ("PER", "M. Brisenuage"), " a visé la feuille ", ("REF", "CTL-E-014"), " à la date du 31/12/2026."),
        case("ec-d08", "dev", "expert", "audit", "La confirmation du stock est adressée au ", ("ADR", "14 venelle des Reflets, Village Imaginaire"), " ; contact ", ("EMAIL", "accuse-e@example.invalid"), " ; contrôler les écarts de quantité."),
        case("ec-d09", "dev", "medium", "audit", "Le rapport de ", ("PER", "Sacha Lueurdune"), " mentionne une anomalie non significative."),
        case("ec-d10", "dev", "hard", "legal", "Registre synthétique : ", ("ORG", "Comptoir des Reflets Inventé"), " ; SIREN ", ("SIREN", "000 000 051"), " ; TVA ", ("TVA", "FR00 000000051"), "."),
        case("ec-d11", "dev", "expert", "legal", "La procuration au nom de ", ("PER", "Maëlle Brisenuage"), " concerne l'établissement ", ("SIRET", "00000005100003"), " domicilié au ", ("ADR", "14 venelle des Reflets, Village Imaginaire"), "."),
        case("ec-d12", "dev", "medium", "legal", "La lettre de mission ", ("REF", "LM-E-719"), " est signée par ", ("ORG", "Atelier des Sillons Fictifs"), "."),
        case("ec-d13", "dev", "easy", "payroll", "Matricule de simulation : ", ("EMP", "PAIE-E-51"), "."),
        case("ec-d14", "dev", "hard", "payroll", "Salarié fictif ", ("PER", "Sacha Lueurdune"), ", né le ", ("DOB", "7 avril 1991"), " ; reliquat 8 jours."),
        case("ec-d15", "dev", "expert", "payroll", "NIR fictif : ", ("NIR", "0 00 00 00 000 051 00"), " ; salarié ", ("EMP", "PAIE-E-51"), " ; montant net 1 800 EUR."),
        case("ec-d16", "dev", "medium", "banking", "IBAN fictif à vérifier : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 051"), " ; transfert de 590 EUR."),
        case("ec-d17", "dev", "hard", "banking", "Remise SEPA de ", ("ORG", "Comptoir des Reflets Inventé"), " sous mandat ", ("REF", "MDT-E-505"), " ; échéance le 10 janvier."),
        case("ec-d18", "dev", "expert", "banking", "Simulation bancaire : donneur d'ordre ", ("PER", "Maëlle Brisenuage"), " ; compte ", ("IBAN", "BE00 0000 0000 0051"), " ; bénéficiaire ", ("ORG", "Atelier des Sillons Fictifs"), "."),
        case("ec-d19", "dev", "hard", "ocr", "MATRlCULE ", ("EMP", "PAIE-E-5I"), "\nMAIL ", ("EMAIL", "accuse-e @ example.invalid"), "\nNET 1800 EUR"),
        case("ec-d20", "dev", "expert", "ocr", "DESTlNATAIRE : ", ("PER", "MAËLLE BRlSENUAGE"), "\n", ("ADR", "8 sente des Nu ées,\nVillage Imaginaire"), "\nDOC ", ("REF", "LM-E-7I9")),
        case("ec-d21", "dev", "hard", "ocr", "TÉL : ", ("TEL", "01.00.00.00.0O"), " ; SIREN ", ("SIREN", "000 000 05I"), " ; scan fictif."),
        case("ec-d22", "dev", "medium", "negative", "Compte 471000, TVA 20 %, total 81,00 EUR. Date de clôture : 31/12/2026."),
        case("ec-d23", "dev", "hard", "negative", "L'article 32 du support public comporte un exemple de numéro 348765123, sans personne associée."),
        case("ec-d24", "dev", "expert", "negative", "Le cours cite Brest pour illustrer le transport maritime. Les numéros 419100 et 471000 sont des comptes généraux, sans référence de dossier."),
        case("ec-h01", "holdout", "expert", "general", "Courrier confidentiel à ", ("PER", "Yuna Feuillebrume"), " ; passage à ", ("LOC", "Rouen"), " avant remise au ", ("ADR", "6 chemin du Halo, Hameau Fictif"), "."),
        case("ec-h02", "holdout", "medium", "general", "Pour confirmer la réception, écrire à ", ("EMAIL", "reception-f@example.invalid"), " ou rappeler ", ("TEL", "+33 6 00 00 00 00"), "."),
        case("ec-h03", "holdout", "hard", "general", "Le pli destiné à ", ("PER", "Éliot Roselac"), " sera remis par ", ("PER", "Yuna Feuillebrume"), " lors du prochain contrôle."),
        case("ec-h04", "holdout", "expert", "accounting", "Balance auxiliaire\n411000;", ("ORG", "Maison des Perles Inventées"), ";", ("REF", "BA-F-660"), ";740,00\n411000;;", ("REF", "BA-F-660"), ";-740,00"),
        case("ec-h05", "holdout", "hard", "accounting", "L'avoir ", ("REF", "AV-F-332"), " émis par ", ("ORG", "Fabrique des Zéphyrs Fictive"), " réduit le solde de 42 EUR."),
        case("ec-h06", "holdout", "medium", "accounting", "Le fournisseur ", ("ORG", "Maison des Perles Inventées"), " demande un extrait du grand livre."),
        case("ec-h07", "holdout", "hard", "audit", "La feuille de revue ", ("REF", "REV-F-78"), " est signée par ", ("PER", "É. Roselac"), " ; aucun écart à signaler."),
        case("ec-h08", "holdout", "expert", "audit", "Le cabinet a confirmé le contrôle auprès de ", ("PER", "Yuna Feuillebrume"), " à ", ("EMAIL", "reception-f@example.invalid"), " pour le dossier ", ("REF", "AUD-F-106"), "."),
        case("ec-h09", "holdout", "medium", "audit", "Visite du dépôt au ", ("ADR", "19 rue des Zéphyrs, Hameau Fictif"), " prévue mardi."),
        case("ec-h10", "holdout", "hard", "legal", "Immatriculation fictive de ", ("ORG", "Fabrique des Zéphyrs Fictive"), " : SIRET ", ("SIRET", "00000006100004"), " ; SIREN ", ("SIREN", "000 000 061"), "."),
        case("ec-h11", "holdout", "expert", "legal", "Le siège de ", ("ORG", "Maison des Perles Inventées"), " est transféré au ", ("ADR", "19 rue des Zéphyrs, Hameau Fictif"), " ; TVA ", ("TVA", "FR00 000000061"), "."),
        case("ec-h12", "holdout", "medium", "legal", "Le représentant ", ("PER", "Éliot Roselac"), " signe la délégation ", ("REF", "DEL-F-601"), "."),
        case("ec-h13", "holdout", "easy", "payroll", "Code interne du salarié : ", ("EMP", "RH-F-61"), "."),
        case("ec-h14", "holdout", "hard", "payroll", "Identité fictive ", ("PER", "Yuna Feuillebrume"), " née le ", ("DOB", "21 août 1993"), " ; base horaire 35."),
        case("ec-h15", "holdout", "expert", "payroll", "Simulation du dossier ", ("EMP", "RH-F-61"), " ; NIR ", ("NIR", "0 00 00 00 000 061 00"), " ; domicile ", ("ADR", "6 chemin du Halo, Hameau Fictif"), "."),
        case("ec-h16", "holdout", "medium", "banking", "IBAN fictif du bénéficiaire : ", ("IBAN", "FR00 0000 0000 0000 0000 0000 061"), "."),
        case("ec-h17", "holdout", "hard", "banking", "Virement de ", ("ORG", "Maison des Perles Inventées"), " ; libellé de dossier ", ("REF", "VIR-F-208"), " ; 225 EUR."),
        case("ec-h18", "holdout", "expert", "banking", "Ordre de paiement signé par ", ("PER", "Éliot Roselac"), " ; compte étranger ", ("IBAN", "DE00 0000 0000 0000 0000 61"), " ; bénéficiaire ", ("ORG", "Fabrique des Zéphyrs Fictive"), "."),
        case("ec-h19", "holdout", "hard", "ocr", "N0M ", ("PER", "YUNA FEUlLLEBRUME"), "\nCOURRIEL ", ("EMAIL", "reception-f@\nexample.invalid"), "\nPAGE 1"),
        case("ec-h20", "holdout", "expert", "ocr", "SIRET ", ("SIRET", "00000006I00004"), "\nAD RESSE ", ("ADR", "19 rue des Zé phyrs,\nHameau Fictif"), "\nRÉF ", ("REF", "AUD-F-I06")),
        case("ec-h21", "holdout", "hard", "ocr", "TÉLÉPH0NE ", ("TEL", "06 00 00 00 0O"), " ; matricule ", ("EMP", "RH-F-6I"), "."),
        case("ec-h22", "holdout", "medium", "negative", "Montant HT 540 EUR, TVA 108 EUR, TTC 648 EUR ; exercice 2026."),
        case("ec-h23", "holdout", "hard", "negative", "Le catalogue public utilise le numéro 672345891 comme identifiant de test sans lien avec un client."),
        case("ec-h24", "holdout", "expert", "negative", "Dans la formation, Rouen illustre une situation logistique fictive. Les références aux chapitres 6 et 14 et aux comptes 401000 et 512000 ne désignent aucun dossier."),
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
