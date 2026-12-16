import { describe, expect, it } from "vitest";
import {
  detect,
  detectWith,
  locate,
  makeEntry,
  transform,
  type Preferences,
} from "./engine";
import { mergeCandidates } from "./hybrid";
import type { Candidate } from "./nlpReview";
import {
  detectionPreferences,
  forgetDictionary,
  loadDetection,
  openDictionary,
  profileOf,
  profiles,
  sealDictionary,
  termProblem,
  updateDetection,
} from "./detection";

const prefs = (p: Partial<Preferences>): Preferences => ({
  off: [],
  always: [],
  never: [],
  ...p,
});
const sample =
  "La société Orme SAS est représentée par M. Jean Martin, tél. 06 11 22 33 44.\nMme Martin signe. Projet Horizon, puis PROJET HORIZON.";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (k) => items.get(k) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (k) => void items.delete(k),
    setItem: (k, v) => void items.set(k, v),
  };
}
const newKey = () =>
  crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);

describe("réglages de détection", () => {
  it("sans réglage, la détection reste celle des règles", () => {
    const plain = detect(sample).map((e) => [e.value, e.kind]);
    const { entries, withheld } = detectWith(sample, [], prefs({}));
    expect(entries.map((e) => [e.value, e.kind])).toEqual(plain);
    expect(withheld).toEqual([]);
  });

  it("le dictionnaire masque toujours un terme, quelle que soit sa casse", () => {
    const { entries } = detectWith(
      sample,
      [],
      prefs({ always: [{ value: "projet horizon", kind: "REF" }] }),
    );
    const terms = entries.filter((e) => /horizon/i.test(e.value));
    expect(terms.map((e) => [e.value, e.kind])).toEqual([
      ["Projet Horizon", "REF"],
      ["PROJET HORIZON", "REF"],
    ]);
    const copy = transform(sample, locate(sample, entries));
    expect(copy).not.toMatch(/horizon/i);
    // A whole word only: never inside a longer one.
    expect(
      detectWith("Horizons lointains", [], {
        ...prefs({ always: [{ value: "Horizon", kind: "LIBRE" }] }),
      }).entries,
    ).toEqual([]);
  });

  it("une valeur à ne jamais masquer reste visible, sans suggestion", () => {
    const { entries, withheld } = detectWith(
      sample,
      [],
      prefs({ never: ["orme  sas"] }),
    );
    expect(entries.map((e) => e.value)).not.toContain("Orme SAS");
    expect(entries.map((e) => e.value)).toContain("Jean Martin");
    expect(withheld).toEqual([]);
  });

  it("une catégorie désactivée n’est pas masquée mais reste signalée", () => {
    const { entries, withheld } = detectWith(
      sample,
      [],
      prefs({ off: ["TEL", "PER"] }),
    );
    expect(entries.map((e) => e.kind)).not.toContain("TEL");
    expect(entries.map((e) => e.kind)).not.toContain("PER");
    expect(entries.map((e) => e.kind)).not.toContain("NOM");
    // The surname after "Mme" follows its person: offered, not masked.
    expect(withheld).toEqual(
      expect.arrayContaining([
        { value: "06 11 22 33 44", kind: "TEL" },
        { value: "Jean Martin", kind: "PER" },
        { value: "Martin", kind: "NOM" },
      ]),
    );
  });

  it("une valeur couverte par une autre protégée n’est pas signalée", () => {
    const text = "Siège : 12 rue des Lilas, 69002 Lyon.";
    const { entries, withheld } = detectWith(text, [], prefs({ off: ["LOC"] }));
    expect(entries.map((e) => e.kind)).toEqual(["ADR"]);
    expect(withheld).toEqual([]);
  });

  it("les valeurs du projet restent masquées quels que soient les réglages", () => {
    const known = [
      makeEntry("Orme SAS", "ORG"),
      makeEntry("Jean Martin", "PER"),
    ];
    const { entries, withheld } = detectWith(
      sample,
      known,
      prefs({ off: ["PER"], never: ["Orme SAS"] }),
    );
    expect(entries).toEqual(expect.arrayContaining(known));
    expect(withheld.map((w) => w.value)).not.toContain("Jean Martin");
  });

  it("le moteur local suit aussi les réglages", () => {
    const text = "Rendez-vous avec Élodie Brume chez Nuage Bleu à Lyon.";
    const at = (value: string, kind: string): Candidate => {
      const start = text.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind,
        sources: ["presidio-business-fr"],
      };
    };
    const merged = mergeCandidates(
      text,
      [],
      [at("Élodie Brume", "PER"), at("Nuage Bleu", "ORG")],
      [],
      500,
      prefs({ off: ["PER"], never: ["nuage bleu"] }),
    );
    expect(merged.entries).toEqual([]);
    expect(merged.withheld).toEqual([{ value: "Élodie Brume", kind: "PER" }]);
  });

  it("refuse une valeur vide, en double ou porteuse de marqueur", () => {
    const p = prefs({ always: [{ value: "Horizon", kind: "LIBRE" }] });
    expect(termProblem("x", p)).toMatch(/deux caractères/);
    expect(termProblem(" HORIZON ", p)).toMatch(/déjà toujours masquée/);
    expect(termProblem("[[PER_0123456789AB]]", p)).toMatch(/marqueur/);
    expect(termProblem("Cabinet Orme", p)).toBe("");
  });
});

describe("dictionnaire scellé", () => {
  const dictionary = {
    always: [{ value: "Projet Horizon", kind: "REF" }],
    never: ["Cabinet Orme"],
  };

  it("est chiffré pour cet ordinateur et se relit", async () => {
    const key = await newKey();
    const sealed = await sealDictionary(dictionary, key);
    expect(atob(sealed)).not.toContain("Horizon");
    expect(await openDictionary(sealed, key)).toEqual(dictionary);
  });

  it("refuse un dictionnaire altéré ou scellé ailleurs", async () => {
    const key = await newKey();
    const sealed = await sealDictionary(dictionary, key);
    await expect(openDictionary(sealed, await newKey())).rejects.toThrow();
    const bytes = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
    bytes[bytes.length - 1] ^= 1;
    await expect(
      openDictionary(btoa(String.fromCharCode(...bytes)), key),
    ).rejects.toThrow();
  });

  it("enregistre, relit, puis bloque l’analyse s’il ne s’ouvre plus", async () => {
    const storage = memoryStorage();
    const key = await newKey();
    await loadDetection(storage, Promise.resolve(key));
    await updateDetection(prefs({ off: ["TEL"], ...dictionary }));
    expect(storage.getItem("detection-off")).toBe('["TEL"]');
    expect(storage.getItem("detection-dictionary")).not.toContain("Horizon");

    await loadDetection(storage, Promise.resolve(key));
    expect(detectionPreferences()).toEqual(
      prefs({ off: ["TEL"], ...dictionary }),
    );

    // Another Windows session: the values cannot be read, so no analysis.
    await loadDetection(storage, newKey());
    expect(() => detectionPreferences()).toThrow(/illisible/);
    await expect(updateDetection(prefs({}))).rejects.toThrow(/illisible/);
    expect(storage.getItem("detection-dictionary")).not.toBeNull();
    forgetDictionary();
    expect(detectionPreferences()).toEqual(prefs({ off: ["TEL"] }));
    expect(storage.getItem("detection-dictionary")).toBeNull();
  });

  it("conserve le dictionnaire et bloque toute modification sans clé Windows", async () => {
    const storage = memoryStorage();
    const key = await newKey();
    const saved = prefs({ off: ["TEL"], ...dictionary });
    await loadDetection(storage, Promise.resolve(key));
    await updateDetection(saved);
    const sealed = storage.getItem("detection-dictionary");

    await loadDetection(storage, Promise.resolve(null));
    expect(detectionPreferences).toThrow(/Clé Windows indisponible/);
    await expect(updateDetection(prefs({}))).rejects.toThrow(
      /Clé Windows indisponible/,
    );
    forgetDictionary();
    expect(storage.getItem("detection-dictionary")).toBe(sealed);
    expect(detectionPreferences).toThrow(/Clé Windows indisponible/);

    await loadDetection(storage, Promise.resolve(key));
    expect(detectionPreferences()).toEqual(saved);
  });

  it("refuse un dictionnaire enregistré mais vide", async () => {
    const storage = memoryStorage();
    storage.setItem("detection-dictionary", "");
    await loadDetection(storage, newKey());
    expect(detectionPreferences).toThrow(/illisible/);
  });

  it("sans clé de l’ordinateur, rien n’est écrit en clair", async () => {
    const storage = memoryStorage();
    await loadDetection(storage, Promise.resolve(null));
    await updateDetection(prefs(dictionary));
    expect(storage.getItem("detection-dictionary")).toBeNull();
    expect(detectionPreferences().always).toEqual(dictionary.always);
  });
});

describe("profils métier", () => {
  it("sont distincts et ne proposent que des catégories détectées", () => {
    const keys = profiles.map((p) => [...p.signalled].sort().join());
    expect(new Set(keys).size).toBe(profiles.length);
    for (const p of profiles) expect(profileOf(p.signalled)).toBe(p);
  });

  it("se déduisent des catégories enregistrées, dans n’importe quel ordre", () => {
    expect(profileOf([])?.name).toBe("Protection renforcée");
    expect(profileOf(["REF", "LOC"])?.name).toBe("Expertise comptable");
    // A choice saved by hand that no profile makes stays custom.
    expect(profileOf(["EMAIL"])).toBeUndefined();
    expect(profileOf(["LOC", "REF", "EMAIL"])).toBeUndefined();
  });

  it("gardent masqués les identifiants des salariés en paie", () => {
    const payroll = profiles.find((p) => p.id === "payroll")!;
    for (const k of ["NIR", "EMP", "DOB", "IBAN", "PER"])
      expect(payroll.signalled).not.toContain(k);
  });

  it("une catégorie proposée reste signalée, jamais masquée ni oubliée", () => {
    const text = "Facture FAC-X-018 de Orme SAS, 69002 Lyon.";
    const audit = profiles.find((p) => p.id === "audit")!;
    const { entries, withheld } = detectWith(
      text,
      [],
      prefs({ off: [...audit.signalled] }),
    );
    expect(entries.some((e) => e.kind === "REF")).toBe(false);
    expect(withheld.some((e) => e.kind === "REF")).toBe(true);
    expect(entries.some((e) => e.kind === "ORG")).toBe(true);
  });

  it("un profil choisi est relu comme tel au lancement suivant", async () => {
    const storage = memoryStorage();
    const key = await newKey();
    await loadDetection(storage, Promise.resolve(key));
    const tax = profiles.find((p) => p.id === "tax")!;
    await updateDetection(prefs({ off: [...tax.signalled] }));
    await loadDetection(storage, Promise.resolve(key));
    expect(profileOf(detectionPreferences().off)).toBe(tax);
  });
});
