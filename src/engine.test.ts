import { describe, it, expect } from "vitest";
import {
  detect,
  labels,
  locate,
  makeEntry,
  restore,
  suggest,
  transform,
} from "./engine";
import { rewrite } from "./documents";
import { needsPassphrase, seal, sealHere, unlock } from "./vault";
describe("Pseudonymisation locale", () => {
  it.each([
    ["jean@example.org", "EMAIL"],
    ["+33 6 11 22 33 44", "TEL"],
    ["012 345 678 00001", "SIRET"],
    ["123456789", "SIREN"],
    ["Orme SAS", "ORG"],
    ["M. Jean Martin", "PER"],
    ["FR76 3000 6000 0112 3456 7890 189", "IBAN"],
  ])("signale %s", (text, kind) => {
    expect(detect(text).map((e) => e.kind)).toContain(kind);
  });
  it("réutilise le même jeton dans la mission, indépendamment de la position", () => {
    const s = "Orme SAS, Orme SAS";
    const [a] = detect(s);
    const b = detect("Texte Orme SAS", [a]);
    expect(b).toEqual([a]);
    const copy = transform(s, locate(s, b));
    expect(copy).toBe(a.token + ", " + a.token);
    expect(transform(copy, restore(copy, b))).toBe(s);
    expect(() => restore(copy, detect(s))).toThrow(/inconnu/);
  });
  it("refuse les marqueurs altérés et les faux retours", () => {
    const a = makeEntry("A");
    for (const text of [
      "rien",
      a.token.toLowerCase(),
      a.token + " [[FAUX]]",
      a.token.slice(1),
    ])
      expect(() => restore(text, [a])).toThrow();
    expect(() => detect(a.token)).toThrow();
  });
  it("signale un marqueur sans crochets ou tronqué", () => {
    const a = makeEntry("Horizon");
    const bare = a.token.slice(2, -2);
    for (const text of [
      a.token + " " + bare,
      a.token + " " + bare.slice(0, -4).toLowerCase(),
    ])
      expect(() => restore(text, [a])).toThrow(/incomplet/);
  });
  it("accepte un identifiant ordinaire proche d’un marqueur", () => {
    const a = makeEntry("Horizon");
    const text = "Le contrat " + a.token + ", voir export_2024120115.csv";
    expect(transform(text, restore(text, [a]))).toBe(
      "Le contrat Horizon, voir export_2024120115.csv",
    );
  });
  it("refuse un chevauchement partiel", () => {
    expect(() => locate("ABCD", [makeEntry("AB"), makeEntry("BCD")])).toThrow();
  });
  it("ne remplace pas un libellé complet par une sous-chaîne", () => {
    const entries = [makeEntry("Jean"), makeEntry("Jean Martin")];
    expect(transform("Jean Martin", locate("Jean Martin", entries))).toBe(
      entries[1].token,
    );
  });
  it("conserve les styles des fragments voisins et les passages multi-fragments", () => {
    const e = makeEntry("Jean Martin");
    const [row] = rewrite(
      [
        [
          { text: "Mme " },
          { text: "Jean ", bold: true },
          { text: "Martin", bold: true },
          { text: " — mandat", italic: true },
        ],
      ],
      locate("Mme Jean Martin — mandat", [e]),
    );
    expect(row[1]).toEqual({ text: e.token, bold: true });
    expect(row[3]).toEqual({ text: " — mandat", italic: true });
  });
});
it("authentifie la sauvegarde et refuse les données modifiées", async () => {
  const entries = [makeEntry("Horizon")],
    pass = "mot de passe fictif";
  const blob = await seal(entries, pass);
  const raw = new Uint8Array(await blob.arrayBuffer());
  expect(await blob.text()).not.toContain("Horizon");
  expect(await unlock(raw, pass)).toEqual(entries);
  await expect(unlock(raw, pass + "!")).rejects.toThrow();
  raw[raw.length - 1] ^= 1;
  await expect(unlock(raw, pass)).rejects.toThrow();
});
it("ouvre sans phrase un coffre lié à cet ordinateur, et seulement ici", async () => {
  const entries = [makeEntry("Horizon"), makeEntry("Brume", "NOM")];
  const key = () =>
    crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
  const here = await key();
  const blob = await sealHere(entries, here);
  const raw = new Uint8Array(await blob.arrayBuffer());
  expect(await blob.text()).not.toContain("Horizon");
  expect(needsPassphrase(raw)).toBe(false);
  expect(await unlock(raw, "", here)).toEqual(entries);
  // Another computer, or a build without the key, cannot open it.
  await expect(unlock(raw, "", await key())).rejects.toThrow(
    "autre ordinateur",
  );
  await expect(unlock(raw, "mot de passe fictif")).rejects.toThrow(
    "ne s’ouvre que sur l’ordinateur",
  );
  raw[raw.length - 1] ^= 1;
  await expect(unlock(raw, "", here)).rejects.toThrow();
  // A passphrase vault still opens, and still asks for its phrase.
  const old = new Uint8Array(
    await (await seal(entries, "mot de passe fictif")).arrayBuffer(),
  );
  expect(needsPassphrase(old)).toBe(true);
  await expect(unlock(old, "", here)).rejects.toThrow("phrase secrète");
  expect(await unlock(old, "mot de passe fictif", here)).toEqual(entries);
});
describe("Aide à la vérification", () => {
  it("numérote les libellés lisibles par type", () => {
    const entries = [
      makeEntry("Jean Martin", "PER"),
      makeEntry("Orme SAS", "ORG"),
      makeEntry("Léa Brume", "PER"),
    ];
    const names = labels(entries);
    expect(entries.map((e) => names.get(e.token))).toEqual([
      "Personne 1",
      "Société 1",
      "Personne 2",
    ]);
  });
  it("suggère un nom propre non reconnu, hors début de phrase", () => {
    const text =
      "Note — Exercice 2026\nLa société Orme SAS est représentée par M. Jean Martin. Le contrat Horizon est renouvelé.";
    expect(suggest(text, detect(text))).toEqual(["Horizon"]);
  });
  it("protège le nom seul après une civilité et ignore les débuts de paragraphe", () => {
    const text =
      "Entité auditée : Brume SAS.\n\nNotre interlocuteur est M. Hugo Renard.\n\nMonsieur Renard confirme la cession.";
    const entries = detect(text);
    const hugo = entries.find((e) => e.value === "Hugo Renard")!;
    expect(entries.find((e) => e.value === "Renard")).toEqual({
      value: "Renard",
      kind: "NOM",
      token: hugo.token.replace("PER_", "NOM_"),
    });
    expect(suggest(text, entries)).toEqual([]);
  });
  it("signale un nom partiel sans nom complet connu", () => {
    const text =
      "Entité auditée : Brume SAS.\n\nMonsieur Renard confirme la cession.";
    expect(detect(text).map((e) => e.value)).not.toContain("Renard");
    expect(suggest(text, detect(text))).toEqual(["Renard"]);
  });
  it("ne suggère rien de déjà protégé ni de banal", () => {
    const h = makeEntry("Horizon");
    expect(suggest("Le contrat Horizon. Selon Paris, rien.", [h])).toEqual([]);
  });
});
