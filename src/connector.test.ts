import { describe, expect, it } from "vitest";
import { detect, locate, makeEntry, transform } from "./engine";
import { word } from "./documents";
import { residuals } from "./residuals";
import { checkedCopies, connect, type Reply } from "./connector";
import {
  createHistory,
  memoryBackend,
  newMissionId,
  type Mission,
} from "./history";

const utf8 = new TextEncoder();
const key = () =>
  crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
function fakeBackend() {
  const published = new Map<string, string[]>();
  return {
    published,
    publish: async (id: string, copies: string[]) =>
      void published.set(id, copies),
    revoke: async (id: string) => void published.delete(id),
    projects: async () => [...published.keys()],
    replies: async (): Promise<Reply[]> => [],
  };
}
const source =
  "La société Orme SAS est représentée par M. Jean Martin.\nContact : jean.martin@example.org";

async function project(copy: (text: string) => Blob) {
  const store = createHistory(memoryBackend(), await key(), true);
  const entries = detect(source);
  const pseudo = transform(source, locate(source, entries));
  const id = newMissionId();
  const restored = await store.keep(id, utf8.encode(source));
  const copied = await store.keep(
    id,
    new Uint8Array(await copy(pseudo).arrayBuffer()),
  );
  const mission: Mission = {
    id,
    created: 1,
    updated: 1,
    entries,
    events: [
      { at: 1, action: "copie", name: "avis.docx", format: "docx", values: 3 },
      {
        at: 2,
        action: "copie",
        name: "bilan.docx",
        format: "docx",
        values: 3,
        file: copied,
      },
      {
        at: 3,
        action: "restitution",
        name: "bilan.txt",
        format: "txt",
        values: 3,
        file: restored,
      },
    ],
  };
  return { store, mission, entries, pseudo };
}
const docx = (text: string) => word(text.split("\n").map((t) => [{ text: t }]));

describe("connecteur MCP local", () => {
  it("repère une valeur du coffre malgré la casse et les espaces", () => {
    const entries = [makeEntry("Jean Martin"), makeEntry("Orme SAS")];
    expect(residuals("Signé : JEAN  martin", entries)).toEqual([entries[0]]);
    expect(residuals("Signé : [[PER_0123456789AB]]", entries)).toEqual([]);
  });

  it("publie le texte des seules copies gardées, sans restitution", async () => {
    const { store, mission, pseudo, entries } = await project(docx);
    expect(entries.length).toBeGreaterThan(1);
    const backend = fakeBackend();
    expect(await connect(mission, store, backend)).toBe(1);
    const [copy] = backend.published.get(mission.id)!;
    expect(copy).toBe(pseudo);
    expect(copy).toMatch(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/);
    for (const e of entries) expect(copy).not.toContain(e.value);
    expect(copy).not.toContain("bilan");
  });

  it("refuse tout le projet si une copie garde une valeur réelle", async () => {
    const { store, mission } = await project(() => docx(source));
    const backend = fakeBackend();
    await expect(connect(mission, store, backend)).rejects.toThrow(
      "contient encore une valeur du coffre",
    );
    expect(backend.published.size).toBe(0);
  });

  it("refuse une copie illisible ou un projet sans copie", async () => {
    const { mission } = await project(docx);
    await expect(
      checkedCopies(mission, async () => {
        throw Error("altéré");
      }),
    ).rejects.toThrow("ne peut pas être relue");
    await expect(
      checkedCopies(
        { ...mission, events: mission.events.slice(2) },
        async () => new Uint8Array(),
      ),
    ).rejects.toThrow("Aucune copie IA");
  });
});
