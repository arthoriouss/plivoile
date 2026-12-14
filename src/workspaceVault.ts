// Separate experimental snapshot format; legacy PLIVOILE1 is unchanged.
const utf8 = new TextEncoder();
const header = utf8.encode("PLIVOILEW1");
const maxDocument = 5 * 1024 * 1024;
const prefixSize = header.length + 16 + 12;
const maxVault = prefixSize + 32 + 32 + maxDocument + 16;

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

function join(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function digest(data: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

function equal(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function validateDocument(data: Uint8Array) {
  if (!data.length || data.length > maxDocument)
    throw Error("Taille de document non prise en charge.");
}

export async function sealWorkspace(
  original: Uint8Array<ArrayBuffer>,
  copy: Uint8Array<ArrayBuffer>,
  password: string,
) {
  validateDocument(original);
  validateDocument(copy);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = join(await digest(original), await digest(copy), original);
  try {
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: header },
      await derive(password, salt),
      clear,
    );
    return join(header, salt, iv, new Uint8Array(encrypted));
  } finally {
    clear.fill(0);
  }
}

export async function restoreWorkspace(
  vault: Uint8Array<ArrayBuffer>,
  copy: Uint8Array<ArrayBuffer>,
  password: string,
) {
  validateDocument(copy);
  if (
    vault.length > maxVault ||
    vault.length <= prefixSize + 64 + 16 ||
    !equal(vault.subarray(0, header.length), header)
  )
    throw Error("Format de coffre de travail invalide.");
  const salt = vault.slice(header.length, header.length + 16);
  const iv = vault.slice(header.length + 16, prefixSize);
  let clear: Uint8Array<ArrayBuffer> | undefined;
  try {
    clear = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: header },
        await derive(password, salt),
        vault.slice(prefixSize),
      ),
    );
    const original = clear.slice(64);
    validateDocument(original);
    if (
      !equal(await digest(copy), clear.subarray(32, 64)) ||
      !equal(await digest(original), clear.subarray(0, 32))
    ) {
      original.fill(0);
      throw Error();
    }
    return original;
  } catch {
    throw Error("Mot de passe incorrect, copie modifiée ou coffre endommagé.");
  } finally {
    clear?.fill(0);
  }
}
