import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Entry } from "./engine";
import { deviceKey, validEntries } from "./vault";

// PLIVHIST1: one mission of the history, sealed with this computer's key.
// The identifier is bound to the record, so files cannot be swapped.
const header = new TextEncoder().encode("PLIVHIST1");
const utf8 = new TextEncoder();

export type MissionEvent = {
  at: number;
  action: "copie" | "restitution";
  // Imported file name, or "Texte collé"; stays sealed on this computer.
  name: string;
  format: string;
  values: number;
};
export type Mission = {
  id: string;
  created: number;
  updated: number;
  entries: Entry[];
  events: MissionEvent[];
};
export type Backend = {
  list(): Promise<[string, Uint8Array][]>;
  put(id: string, data: Uint8Array): Promise<void>;
  remove(id: string): Promise<void>;
};
export type History = {
  // False when missions only last for this session.
  persistent: boolean;
  list(): Promise<{ missions: Mission[]; unreadable: number }>;
  save(mission: Mission): Promise<void>;
  remove(id: string): Promise<void>;
};

export function newMissionId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const aad = (id: string) => new Uint8Array([...header, ...utf8.encode(id)]);

function checked(id: string, value: unknown): Mission {
  const m = value as Mission;
  const number = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (
    !m ||
    m.id !== id ||
    !/^[0-9a-f]{32}$/.test(id) ||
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
        number(e.values),
    ) ||
    !Array.isArray(m.entries) ||
    m.entries.length > 500
  )
    throw Error();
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
  };
}

export function memoryBackend(): Backend {
  const files = new Map<string, Uint8Array>();
  return {
    list: async () => [...files],
    put: async (id, data) => void files.set(id, data),
    remove: async (id) => void files.delete(id),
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
