import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Entry } from "./engine";
import type { History, Mission } from "./history";
import { readSource } from "./documents";

// The local MCP connector: a connected project publishes the text of its
// checked copies for an AI client on this computer (docs/mcp-connector.md).

export type Reply = { name: string; text: string };
export type ConnectorBackend = {
  publish(id: string, copies: string[]): Promise<void>;
  revoke(id: string): Promise<void>;
  projects(): Promise<string[]>;
  replies(id: string): Promise<Reply[]>;
};

const fold = (s: string) =>
  s.normalize("NFC").toLocaleLowerCase("fr").replace(/\s+/gu, " ");

/** Vault values still present in a text, ignoring case and spacing. */
export function residuals(text: string, entries: Entry[]) {
  const folded = fold(text);
  return entries.filter((e) => {
    const value = fold(e.value).trim();
    return value && folded.includes(value);
  });
}

/**
 * The text of every copy kept with the project, in order. Only copies:
 * restitutions hold real values. These copies left the review's export
 * checks; each is read back and checked again against the whole vault.
 * One unreadable copy or one residual value and nothing is published.
 */
export async function checkedCopies(
  mission: Mission,
  open: (file: string) => Promise<Uint8Array<ArrayBuffer>>,
  read: (data: Uint8Array<ArrayBuffer>, format: string) => Promise<string> = (
    data,
    format,
  ) => readSource(new File([data], "copie." + format)).then((s) => s.text),
) {
  const texts: string[] = [];
  for (const e of mission.events) {
    if (e.action !== "copie" || !e.file) continue;
    let text: string;
    try {
      text = await read(await open(e.file), e.format);
    } catch {
      throw Error(
        "Une copie du projet ne peut pas être relue : rien n’a été connecté.",
      );
    }
    if (residuals(text, mission.entries).length)
      throw Error(
        "Une copie du projet contient encore une valeur du coffre : rien n’a été connecté. Refaites cette copie avant de connecter le projet.",
      );
    if (text.trim()) texts.push(text);
  }
  if (!texts.length)
    throw Error(
      "Aucune copie IA gardée dans ce projet : exportez d’abord une copie.",
    );
  return texts;
}

/** Checks then publishes the project's copies; replaces earlier ones. */
export async function connect(
  mission: Mission,
  store: History,
  backend: ConnectorBackend,
) {
  const copies = await checkedCopies(mission, (file) =>
    store.file(mission.id, file),
  );
  await backend.publish(mission.id, copies);
  return copies.length;
}

const tauriConnector: ConnectorBackend = {
  publish: (id, copies) =>
    invoke("connector_publish", { id, copies }).then(() => {}),
  revoke: (id) => invoke("connector_revoke", { id }).then(() => {}),
  projects: () => invoke<string[]>("connector_projects"),
  replies: async (id) =>
    (await invoke<[string, string][]>("connector_replies", { id })).map(
      ([name, text]) => ({ name, text }),
    ),
};

/** Only the desktop app can serve an MCP client. */
export function connector(): ConnectorBackend | null {
  return isTauri() ? tauriConnector : null;
}

/** The Claude Desktop entry that starts this app as an MCP server. */
export async function claudeConfig() {
  const command = isTauri()
    ? await invoke<string>("connector_server")
    : "plivoile.exe";
  return JSON.stringify(
    { mcpServers: { plivoile: { command, args: ["--mcp"] } } },
    null,
    2,
  );
}
