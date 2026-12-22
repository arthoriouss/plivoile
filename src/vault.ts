import { invoke, isTauri } from "@tauri-apps/api/core";
import { maxValues, type Entry } from "./engine";

/** Largest vault file: room for the most values a mission may hold. */
export const maxVaultBytes = 20_000_000;
const utf8 = new TextEncoder();
// PLIVOILE1: sealed with a passphrase, opens anywhere.
// PLIVOILE2: sealed with this computer's key, opens here without a phrase.
const header = utf8.encode("PLIVOILE1");
const deviceHeader = utf8.encode("PLIVOILE2");
const starts = (data: Uint8Array, h: Uint8Array) =>
  h.every((b, i) => data[i] === b);
export const needsPassphrase = (data: Uint8Array) =>
  !starts(data, deviceHeader);

let device: Promise<CryptoKey | null> | undefined;
/** This computer's vault key, from the Windows session; null elsewhere. */
export function deviceKey() {
  device ??= isTauri()
    ? invoke<number[]>("device_vault_key")
        .then((raw) =>
          crypto.subtle.importKey(
            "raw",
            new Uint8Array(raw),
            "AES-GCM",
            false,
            ["encrypt", "decrypt"],
          ),
        )
        .catch(() => null)
    : Promise.resolve(null);
  return device;
}
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 12) throw Error("Choisissez au moins 12 caractères.");
  const raw = await crypto.subtle.importKey(
    "raw",
    utf8.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
/** Seal for this computer only: no passphrase to type or to lose. */
export async function sealHere(entries: Entry[], key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: deviceHeader },
    key,
    utf8.encode(JSON.stringify(entries)),
  );
  return new Blob([deviceHeader, iv, data]);
}
export async function seal(entries: Entry[], password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header },
    await derive(password, salt),
    utf8.encode(JSON.stringify(entries)),
  );
  return new Blob([header, salt, iv, data]);
}
export async function unlock(
  data: Uint8Array,
  password: string,
  here: CryptoKey | null = null,
): Promise<Entry[]> {
  if (data.length > maxVaultBytes) throw Error("Format de coffre invalide.");
  if (starts(data, deviceHeader)) {
    if (!here)
      throw Error(
        "Ce coffre ne s’ouvre que sur l’ordinateur et la session Windows qui l’ont créé.",
      );
    try {
      const clear = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: data.slice(9, 21),
          additionalData: deviceHeader,
        },
        here,
        data.slice(21),
      );
      return checked(clear);
    } catch {
      throw Error(
        "Ce coffre a été créé sur un autre ordinateur ou une autre session Windows, ou il est endommagé.",
      );
    }
  }
  if (!starts(data, header)) throw Error("Format de coffre invalide.");
  if (!password)
    throw Error("Ce coffre est protégé par une phrase secrète : saisissez-la.");
  const key = await derive(password, data.slice(9, 25));
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(25, 37), additionalData: header },
      key,
      data.slice(37),
    );
    return checked(clear);
  } catch {
    throw Error("Mot de passe incorrect ou coffre endommagé.");
  }
}
function checked(clear: ArrayBuffer): Entry[] {
  const entries = JSON.parse(new TextDecoder().decode(clear));
  if (!Array.isArray(entries) || !entries.length) throw Error();
  return validEntries(entries);
}
/** Mappings as a vault or the history stores them; throws otherwise. */
export function validEntries(entries: unknown): Entry[] {
  if (
    !Array.isArray(entries) ||
    entries.length > maxValues ||
    !entries.every(
      (e) =>
        typeof e.value === "string" &&
        e.value.length &&
        typeof e.kind === "string" &&
        /^\[\[[A-Z]+_[0-9A-F]{12}\]\]$/.test(e.token) &&
        !e.value.includes("[["),
    )
  )
    throw Error("Correspondances illisibles : coffre non enregistré.");
  if (
    new Set(entries.map((e) => e.token)).size !== entries.length ||
    new Set(entries.map((e) => e.value)).size !== entries.length
  )
    throw Error("Correspondances en double : coffre non enregistré.");
  return entries;
}
