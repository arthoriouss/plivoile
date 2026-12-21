import { useSyncExternalStore } from "react";
import { detectedKinds, fold, noPreferences, type Preferences } from "./engine";
import { deviceKey } from "./vault";

// The detection settings. The kinds left out are only codes and are kept in
// clear. The personal dictionary holds confidential values: it is sealed
// with this computer's key (the vault and project key, protected by the
// Windows session) before it reaches local storage, never written in clear
// and never logged. Without a key, only a new dictionary may be session-only.
// PLIVDICT1: header, then IV, then AES-GCM of the JSON, header as AAD.
const header = new TextEncoder().encode("PLIVDICT1");
const OFF = "detection-off";
const DICTIONARY = "detection-dictionary";
export const MAX_TERMS = 200;
export const termKinds = [...detectedKinds, "LIBRE"] as const;
type Dictionary = Pick<Preferences, "always" | "never">;

/** Why a value cannot enter the dictionary, or "" when it can. */
export function termProblem(value: string, prefs: Preferences) {
  const v = value.trim();
  if (v.length < 2) return "Saisissez au moins deux caractères.";
  if (v.length > 200) return "200 caractères au plus.";
  if (/[\n\r]/.test(v)) return "Une valeur tient sur une ligne.";
  if (v.includes("[[") || v.includes("]]"))
    return "Une valeur ne contient pas de marqueur.";
  const f = fold(v);
  if (prefs.always.some((t) => fold(t.value) === f))
    return "Cette valeur est déjà toujours masquée.";
  if (prefs.never.some((n) => fold(n) === f))
    return "Cette valeur est déjà laissée visible.";
  return "";
}

/** The dictionary as stored; throws on anything else. */
export function checkedDictionary(value: unknown): Dictionary {
  const d = value as Dictionary;
  const text = (v: unknown) =>
    typeof v === "string" &&
    v.trim().length >= 2 &&
    v.length <= 200 &&
    !/[\n\r]|\[\[|\]\]/.test(v);
  if (
    !d ||
    !Array.isArray(d.always) ||
    !Array.isArray(d.never) ||
    d.always.length > MAX_TERMS ||
    d.never.length > MAX_TERMS ||
    !d.always.every(
      (t) =>
        t && text(t.value) && (termKinds as readonly string[]).includes(t.kind),
    ) ||
    !d.never.every(text)
  )
    throw Error();
  return {
    always: d.always.map(({ value, kind }) => ({ value, kind })),
    never: [...d.never],
  };
}

/**
 * Professional profiles: each names the kinds only signalled, left to a
 * person's decision at the review; every other kind is masked at once. A
 * profile is read from the kinds left out, so settings saved before profiles
 * existed keep their meaning; any other choice is "custom". Amounts and
 * dates are not detected: they stay visible whatever the profile.
 */
export type Kind = (typeof detectedKinds)[number];
export const profiles = [
  {
    id: "strict",
    name: "Protection renforcée",
    help: "Toutes les catégories sont masquées d’office.",
    signalled: [],
  },
  {
    id: "accounting",
    name: "Expertise comptable",
    help: "Villes et références de pièces proposées : vérifiez aussi les sociétés liées et les montants.",
    signalled: ["LOC", "REF"],
  },
  {
    id: "audit",
    name: "Commissariat aux comptes",
    help: "Références de pièces proposées, vérifiez les signataires, les dirigeants et les montants.",
    signalled: ["REF"],
  },
  {
    id: "payroll",
    name: "Gestion sociale et paie",
    help: "Villes proposées ; matricules, n° de sécurité sociale et dates de naissance toujours masqués.",
    signalled: ["LOC"],
  },
  {
    id: "tax",
    name: "Fiscalité",
    help: "Villes, références et n° de TVA proposés, pour contrôler les factures et la TVA.",
    signalled: ["LOC", "REF", "TVA"],
  },
  {
    id: "legal",
    name: "Juridique",
    help: "Villes et SIREN proposés : publics au registre, souvent cités dans les actes.",
    signalled: ["LOC", "SIREN"],
  },
] as const satisfies readonly {
  id: string;
  name: string;
  help: string;
  signalled: readonly Kind[];
}[];
export type Profile = (typeof profiles)[number];

/** The profile whose signalled kinds are exactly these, or undefined. */
export function profileOf(off: readonly string[]) {
  const set = new Set(off);
  return profiles.find(
    (p) =>
      p.signalled.length === set.size &&
      p.signalled.every((k: string) => set.has(k)),
  );
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function sealDictionary(d: Dictionary, key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header },
    key,
    new TextEncoder().encode(JSON.stringify(checkedDictionary(d))),
  );
  return b64(new Uint8Array([...header, ...iv, ...new Uint8Array(data)]));
}

/** Opens a sealed dictionary; throws if altered or from another key. */
export async function openDictionary(sealed: string, key: CryptoKey) {
  const data = unb64(sealed);
  if (!header.every((b, i) => data[i] === b)) throw Error();
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(9, 21), additionalData: header },
    key,
    data.slice(21),
  );
  return checkedDictionary(JSON.parse(new TextDecoder().decode(clear)));
}

function readOff(storage: Storage) {
  try {
    const off: unknown = JSON.parse(storage.getItem(OFF) ?? "[]");
    return Array.isArray(off)
      ? detectedKinds.filter((k) => off.includes(k))
      : [];
  } catch {
    return [];
  }
}

// loading: not read yet; kept: sealed on this computer; session: no key,
// kept in memory; unreadable: a sealed dictionary that does not open.
export const keyUnavailable =
  "Clé Windows indisponible. Le dictionnaire est conservé. Relancez Plivoile dans la session Windows d’origine pour reprendre l’analyse.";
export type Status =
  "unavailable" | "loading" | "kept" | "session" | "unreadable";
type State = { prefs: Preferences; status: Status };
let state: State = { prefs: noPreferences, status: "loading" };
let key: CryptoKey | null = null;
let store: Storage | undefined;
const listeners = new Set<() => void>();
function set(next: State) {
  state = next;
  for (const l of listeners) l();
}

/** Reads the settings once at launch. */
export async function loadDetection(
  storage: Storage = localStorage,
  device: Promise<CryptoKey | null> = deviceKey(),
) {
  store = storage;
  key = await device;
  const off = readOff(storage);
  const sealed = storage.getItem(DICTIONARY);
  if (sealed === null)
    return set({
      prefs: { ...noPreferences, off },
      status: key ? "kept" : "session",
    });
  if (!key)
    return set({ prefs: { ...noPreferences, off }, status: "unavailable" });
  try {
    const d = await openDictionary(sealed, key);
    set({ prefs: { off, ...d }, status: "kept" });
  } catch {
    // Kept as it is: the user decides to empty it from the settings.
    set({ prefs: { ...noPreferences, off }, status: "unreadable" });
  }
}

/** Saves new settings; the dictionary is sealed before it is stored. */
export async function updateDetection(prefs: Preferences) {
  if (!store || state.status === "loading")
    throw Error("Réglages de détection en cours de lecture.");
  detectionPreferences();
  const off = detectedKinds.filter((k) => prefs.off.includes(k));
  const dictionary = checkedDictionary(prefs);
  store.setItem(OFF, JSON.stringify(off));
  if (key) store.setItem(DICTIONARY, await sealDictionary(dictionary, key));
  set({
    prefs: { off, ...dictionary },
    status: key ? "kept" : "session",
  });
}

/** Empties a dictionary that no longer opens. */
export function forgetDictionary() {
  if (state.status !== "unreadable") return;
  store?.removeItem(DICTIONARY);
  set({
    prefs: { ...state.prefs, always: [], never: [] },
    status: key ? "kept" : "session",
  });
}

/**
 * The settings for a new analysis. Refused while they are read, or when
 * the dictionary does not open: its values would silently stay visible.
 */
export function detectionPreferences(): Preferences {
  if (state.status === "loading")
    throw Error("Réglages de détection en cours de lecture. Réessayez.");
  if (state.status === "unavailable") throw Error(keyUnavailable);
  if (state.status === "unreadable")
    throw Error(
      "Dictionnaire personnel illisible : videz-le dans Réglages › Détection avant d’analyser.",
    );
  return state.prefs;
}

export function useDetection() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
