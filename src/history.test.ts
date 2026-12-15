import { describe, expect, it } from "vitest";
import { makeEntry } from "./engine";
import {
  createHistory,
  memoryBackend,
  newMissionId,
  type Backend,
  type Mission,
} from "./history";

const key = () =>
  crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
function mission(updated = 2): Mission {
  return {
    id: newMissionId(),
    created: 1,
    updated,
    entries: [makeEntry("Jean Martin")],
    events: [
      { at: 2, action: "copie", name: "avis.pdf", format: "pdf", values: 1 },
    ],
  };
}
function spy() {
  const inner = memoryBackend();
  const files = new Map<string, Uint8Array>();
  const backend: Backend = {
    list: async () => [...files],
    put: async (id, data) => void files.set(id, data),
    remove: inner.remove,
  };
  return { backend, files };
}

describe("historique des missions", () => {
  it("garde chaque mission scellée et la relit à l’identique", async () => {
    const { backend, files } = spy();
    const store = createHistory(backend, await key(), true);
    const first = mission(2);
    const second = mission(5);
    await store.save(first);
    await store.save(second);
    const stored = new TextDecoder("latin1").decode(files.get(first.id));
    expect(stored.startsWith("PLIVHIST1")).toBe(true);
    expect(stored).not.toContain("Jean Martin");
    expect(stored).not.toContain("avis.pdf");
    const { missions, unreadable } = await store.list();
    expect(missions).toEqual([second, first]);
    expect(unreadable).toBe(0);
  });

  it("met à jour une mission sans la dupliquer, puis la supprime", async () => {
    const store = createHistory(memoryBackend(), await key(), false);
    const m = mission();
    await store.save(m);
    await store.save({ ...m, updated: 9, entries: [] });
    expect((await store.list()).missions).toEqual([
      { ...m, updated: 9, entries: [] },
    ]);
    await store.remove(m.id);
    expect((await store.list()).missions).toEqual([]);
  });

  it("écarte un fichier modifié, échangé ou scellé par une autre clé", async () => {
    const { backend, files } = spy();
    const store = createHistory(backend, await key(), true);
    const a = mission();
    const b = mission();
    await store.save(a);
    await store.save(b);
    // Swapped contents: each record is bound to its identifier.
    const [da, db] = [files.get(a.id)!, files.get(b.id)!];
    files.set(a.id, db);
    files.set(b.id, da);
    expect(await store.list()).toEqual({ missions: [], unreadable: 2 });
    files.set(a.id, da);
    const altered = da.slice();
    altered[altered.length - 1] ^= 1;
    files.set(b.id, altered);
    expect(await store.list()).toEqual({ missions: [a], unreadable: 1 });
    const other = createHistory(backend, await key(), true);
    expect((await other.list()).unreadable).toBe(2);
  });

  it("refuse d’enregistrer une mission invalide", async () => {
    const store = createHistory(memoryBackend(), await key(), true);
    const m = mission();
    await expect(
      store.save({ ...m, entries: [{ ...m.entries[0], token: "X" }] }),
    ).rejects.toThrow();
    await expect(store.save({ ...m, id: "../x" })).rejects.toThrow();
  });
});
