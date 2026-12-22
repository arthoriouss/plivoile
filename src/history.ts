import { invoke, isTauri } from "@tauri-apps/api/core";
import { maxValues, type Entry } from "./engine";
import { deviceKey, validEntries } from "./vault";

// PLIVHIST1: one mission of the history, sealed with this computer's key.
// The identifier is bound to the record, so files cannot be swapped.
const header = new TextEncoder().encode("PLIVHIST1");
// PLIVFILE1: a copy or restitution kept with its project, bound to both
// identifiers so it cannot be moved to another project.
const fileHeader = new TextEncoder().encode("PLIVFILE1");
const utf8 = new TextEncoder();
// The largest file the desktop app writes out.
export const MAX_KEPT = 25_000_000;

export type MissionEvent = {
  at: number;
  action: "copie" | "restitution";
  // Imported file name, or "Texte collé"; stays sealed on this computer.
  name: string;
  format: string;
  values: number;
  // The written file, kept sealed to download it again; absent before
  // projects, or when it could not be kept.
  file?: string;
  // Original pixels under the covers of a PDF image copy, kept sealed to
  // put them back at its restitution; absent for any other copy.
  originals?: string;
};
// A project: one mission, its documents and the vault they share.
// Fields added for projects are optional, so older missions still read.
export type Mission = {
  id: string;
  created: number;
  updated: number;
  entries: Entry[];
  events: MissionEvent[];
  name?: string;
  done?: boolean;
  // Codes that left in a copy: a reply is checked against them only.
  sent?: string[];
  // Values the recheck of a copy found and a person left visible: no
  // longer findings in this project's copies. Confidential, sealed here.
  cleared?: string[];
};
export type Backend = {
  list(): Promise<[string, Uint8Array][]>;
  put(id: string, data: Uint8Array): Promise<void>;
  // Removes the mission and every file kept with it.
  remove(id: string): Promise<void>;
  putFile(id: string, file: string, data: Uint8Array): Promise<void>;
  getFile(id: string, file: string): Promise<Uint8Array>;
};
export type History = {
  // False when missions only last for this session.
  persistent: boolean;
  list(): Promise<{ missions: Mission[]; unreadable: number }>;
  save(mission: Mission): Promise<void>;
  remove(id: string): Promise<void>;
  // Seals a written file for a project; returns its identifier.
  keep(id: string, data: Uint8Array<ArrayBuffer>): Promise<string>;
  // Opens a kept file; fails if it was altered or moved.
  file(id: string, file: string): Promise<Uint8Array<ArrayBuffer>>;
};

export function newMissionId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const aad = (id: string) => new Uint8Array([...header, ...utf8.encode(id)]);
const fileAad = (id: string, file: string) =>
  new Uint8Array([...fileHeader, ...utf8.encode(id + "/" + file)]);
const hex32 = /^[0-9a-f]{32}$/;

function checked(id: string, value: unknown): Mission {
  const m = value as Mission;
  const number = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (
    !m ||
    m.id !== id ||
    !hex32.test(id) ||
    (m.name !== undefined &&
      (typeof m.name !== "string" || m.name.length > 200)) ||
    (m.done !== undefined && typeof m.done !== "boolean") ||
    (m.sent !== undefined &&
      (!Array.isArray(m.sent) ||
        m.sent.length > maxValues ||
        !m.sent.every((t) => typeof t === "string" && t.length <= 64))) ||
    (m.cleared !== undefined &&
      (!Array.isArray(m.cleared) ||
        m.cleared.length > maxValues ||
        !m.cleared.every(
          (v) => typeof v === "string" && v.length > 0 && v.length <= 1000,
        ))) ||
    !number(m.created) ||
    !number(m.updated) ||
    !Array.isArray(m.events) ||
    m.events.length > 1000 ||
    !m.events.every(
      (e) =>
        number(e.at) &&
        (e.action === "copie" || e.action === "restitution") &&
        typeof e.name === "string" &&
        e.name.length <= 500 &&
        typeof e.format === "string" &&
        number(e.values) &&
        (e.file === undefined ||
          (typeof e.file === "string" && hex32.test(e.file))) &&
        (e.originals === undefined ||
          (typeof e.originals === "string" && hex32.test(e.originals))),
    ) ||
    !Array.isArray(m.entries) ||
    m.entries.length > maxValues
  )
    throw Error("Projet illisible : il n’a pas été enregistré.");
  if (m.entries.length) validEntries(m.entries);
  return m;
}

export function createHistory(
  backend: Backend,
  key: CryptoKey,
  persistent: boolean,
): History {
  async function open(id: string, data: Uint8Array) {
    if (!header.every((b, i) => data[i] === b)) throw Error();
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.slice(9, 21), additionalData: aad(id) },
      key,
      data.slice(21),
    );
    return checked(id, JSON.parse(new TextDecoder().decode(clear)));
  }
  return {
    persistent,
    async list() {
      const missions: Mission[] = [];
      let unreadable = 0;
      for (const [id, data] of await backend.list())
        try {
          missions.push(await open(id, data));
        } catch {
          unreadable++;
        }
      missions.sort((a, b) => b.updated - a.updated);
      return { missions, unreadable };
    },
    async save(mission) {
      checked(mission.id, mission);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(mission.id) },
        key,
        utf8.encode(JSON.stringify(mission)),
      );
      await backend.put(
        mission.id,
        new Uint8Array([...header, ...iv, ...new Uint8Array(data)]),
      );
    },
    remove: (id) => backend.remove(id),
    async keep(id, data) {
      if (!hex32.test(id) || !data.length || data.length > MAX_KEPT)
        throw Error("Fichier non conservé.");
      const file = newMissionId();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: fileAad(id, file) },
        key,
        data,
      );
      await backend.putFile(
        id,
        file,
        new Uint8Array([...fileHeader, ...iv, ...new Uint8Array(sealed)]),
      );
      return file;
    },
    async file(id, file) {
      const failed = Error(
        "Fichier introuvable ou endommagé : il ne peut plus être téléchargé.",
      );
      if (!hex32.test(id) || !hex32.test(file)) throw failed;
      try {
        const data = await backend.getFile(id, file);
        if (!fileHeader.every((b, i) => data[i] === b)) throw failed;
        return new Uint8Array(
          await crypto.subtle.decrypt(
            {
              name: "AES-GCM",
              iv: data.slice(9, 21),
              additionalData: fileAad(id, file),
            },
            key,
            data.slice(21),
          ),
        );
      } catch {
        throw failed;
      }
    },
  };
}

export function memoryBackend(): Backend {
  const files = new Map<string, Uint8Array>();
  const kept = new Map<string, Uint8Array>();
  return {
    list: async () => [...files],
    put: async (id, data) => void files.set(id, data),
    remove: async (id) => {
      files.delete(id);
      for (const k of [...kept.keys()])
        if (k.startsWith(id + "/")) kept.delete(k);
    },
    putFile: async (id, file, data) => void kept.set(id + "/" + file, data),
    getFile: async (id, file) => {
      const data = kept.get(id + "/" + file);
      if (!data) throw Error();
      return data;
    },
  };
}
const tauriBackend: Backend = {
  list: async () =>
    (await invoke<[string, number[]][]>("missions_list")).map(
      ([id, bytes]) => [id, new Uint8Array(bytes)] as [string, Uint8Array],
    ),
  put: (id, data) =>
    invoke("mission_save", { id, bytes: Array.from(data) }).then(() => {}),
  remove: (id) => invoke("mission_delete", { id }).then(() => {}),
  putFile: (id, file, data) =>
    invoke("mission_file_save", data, {
      headers: { "x-mission": id, "x-file": file },
    }).then(() => {}),
  getFile: async (id, file) =>
    new Uint8Array(
      await invoke<ArrayBuffer>("mission_file_read", { id, file }),
    ),
};

let shared: Promise<History> | undefined;
/**
 * The desktop app keeps missions in its data folder, sealed with this
 * computer's key. Without that key, they last for this session only.
 */
export function history() {
  shared ??= deviceKey().then(async (key) =>
    key && isTauri()
      ? createHistory(tauriBackend, key, true)
      : createHistory(
          memoryBackend(),
          await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"],
          ),
          false,
        ),
  );
  return shared;
}
