import type { Entry } from "./engine";
const utf8 = new TextEncoder();
const header = utf8.encode("PLIVOILE1");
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
): Promise<Entry[]> {
  if (!header.every((b, i) => data[i] === b) || data.length > 5000000)
    throw Error("Format de coffre invalide.");
  const key = await derive(password, data.slice(9, 25));
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(25, 37), additionalData: header },
      key,
      data.slice(37),
    );
    const entries = JSON.parse(new TextDecoder().decode(clear));
    if (
      !Array.isArray(entries) ||
      !entries.length ||
      entries.length > 500 ||
      !entries.every(
        (e) =>
          typeof e.value === "string" &&
          e.value.length &&
          typeof e.kind === "string" &&
          /^\[\[[A-Z]+_[0-9A-F]{12}\]\]$/.test(e.token) &&
          !e.value.includes("[["),
      )
    )
      throw Error();
    if (
      new Set(entries.map((e) => e.token)).size !== entries.length ||
      new Set(entries.map((e) => e.value)).size !== entries.length
    )
      throw Error();
    return entries;
  } catch {
    throw Error("Mot de passe incorrect ou coffre endommagé.");
  }
}
