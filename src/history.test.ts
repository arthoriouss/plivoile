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
    remove: async (id) => {
      files.delete(id);
      await inner.remove(id);
    },
    putFile: async (id, file, data) => {
      kept.set(id + "/" + file, data);
      await inner.putFile(id, file, data);
    },
    getFile: inner.getFile,
  };
  const kept = new Map<string, Uint8Array>();
  return { backend, files, kept, inner };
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
    ).rejects.toThrow(/illisibles/);
    // The reason reaches the screen: never a refusal without a word.
    await expect(
      store.save({ ...m, entries: [m.entries[0], m.entries[0]] }),
    ).rejects.toThrow(/en double/);
    await expect(store.save({ ...m, id: "../x" })).rejects.toThrow(/Projet/);
  });

  it("relit une mission d’avant les projets, sans nom ni fichier", async () => {
    const store = createHistory(memoryBackend(), await key(), true);
    const m = mission();
    await store.save(m);
    const [read] = (await store.list()).missions;
    expect(read).toEqual(m);
    expect(read.name).toBeUndefined();
    expect(read.events[0].file).toBeUndefined();
  });

  it("garde le nom, le statut et le fichier de chaque document", async () => {
    const store = createHistory(memoryBackend(), await key(), true);
    const m = mission();
    const file = await store.keep(m.id, new TextEncoder().encode("copie"));
    const named: Mission = {
      ...m,
      name: "Clôture 2026",
      done: true,
      events: [{ ...m.events[0], file }],
    };
    await store.save(named);
    expect((await store.list()).missions).toEqual([named]);
    await expect(
      store.save({ ...named, name: "x".repeat(201) }),
    ).rejects.toThrow();
    const sent = { ...named, sent: ["[[PER_0123456789AB]]"] };
    await store.save(sent);
    expect((await store.list()).missions).toEqual([sent]);
    await expect(
      store.save({ ...named, sent: [42] as unknown as string[] }),
    ).rejects.toThrow();
    // Values a recheck found and the user left visible stay with it.
    const cleared = { ...named, cleared: ["contact@exemple.invalid"] };
    await store.save(cleared);
    expect((await store.list()).missions).toEqual([cleared]);
    await expect(store.save({ ...named, cleared: [""] })).rejects.toThrow();
    await expect(
      store.save({ ...named, cleared: "x" as unknown as string[] }),
    ).rejects.toThrow();
    await expect(
      store.save({ ...named, events: [{ ...m.events[0], file: "../x" }] }),
    ).rejects.toThrow();
  });

  it("garde les pixels d’origine d’une copie image à part, et les relit", async () => {
    const store = createHistory(memoryBackend(), await key(), true);
    const m = mission();
    expect(m.events[0].originals).toBeUndefined();
    const pixels = new Uint8Array([1, 2, 3]);
    const originals = await store.keep(m.id, pixels);
    const copied: Mission = { ...m, events: [{ ...m.events[0], originals }] };
    await store.save(copied);
    const [read] = (await store.list()).missions;
    expect(read).toEqual(copied);
    expect(await store.file(m.id, read.events[0].originals!)).toEqual(pixels);
    await expect(
      store.save({ ...m, events: [{ ...m.events[0], originals: "../x" }] }),
    ).rejects.toThrow();
  });

  it("scelle chaque fichier gardé et refuse un fichier altéré ou déplacé", async () => {
    const { backend, kept } = spy();
    const store = createHistory(backend, await key(), true);
    const a = mission();
    const b = mission();
    const data = new TextEncoder().encode("Jean Martin, Orme SAS");
    const file = await store.keep(a.id, data);
    const sealed = kept.get(a.id + "/" + file)!;
    expect(new TextDecoder("latin1").decode(sealed)).toMatch(/^PLIVFILE1/);
    expect(new TextDecoder("latin1").decode(sealed)).not.toContain("Martin");
    expect(await store.file(a.id, file)).toEqual(data);
    // Moved to another project: bound to its own.
    await backend.putFile(b.id, file, sealed);
    await expect(store.file(b.id, file)).rejects.toThrow(/endommagé/);
    const altered = sealed.slice();
    altered[altered.length - 1] ^= 1;
    await backend.putFile(a.id, file, altered);
    await expect(store.file(a.id, file)).rejects.toThrow(/endommagé/);
    await expect(store.file(a.id, "../" + file)).rejects.toThrow();
    await expect(store.keep(a.id, new Uint8Array())).rejects.toThrow();
  });

  it("supprime les fichiers gardés avec leur projet", async () => {
    const store = createHistory(memoryBackend(), await key(), true);
    const a = mission();
    const b = mission();
    const fa = await store.keep(a.id, new Uint8Array([1]));
    const fb = await store.keep(b.id, new Uint8Array([2]));
    await store.remove(a.id);
    await expect(store.file(a.id, fa)).rejects.toThrow();
    expect(await store.file(b.id, fb)).toEqual(new Uint8Array([2]));
  });
});
