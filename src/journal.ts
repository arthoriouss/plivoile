import type { Mission } from "./history";

// The journal: a read-only audit trail of what was done, never of what the
// documents hold. Copies and restitutions come from the sealed history;
// actions the history does not keep (vault, connector, updates) are kept
// here, by project identifier only, so no title, file name or value is
// ever stored outside the history.

export type ActivityAction =
  | "coffre-export"
  | "coffre-ouvert"
  | "ia-connectee"
  | "ia-deconnectee"
  | "mise-a-jour";
export type Activity = {
  at: number;
  action: ActivityAction;
  // Identifier of the project concerned, when there is one.
  project?: string;
  // Number of values in the vault, for a vault export or opening.
  values?: number;
  // Installed version, for an update.
  version?: string;
};
export type JournalRow = {
  at: number;
  action: string;
  project: string;
  format: string;
  // Values masked in a copy; null when it does not apply.
  masked: number | null;
  // Codes restored in a reply; null when it does not apply.
  restored: number | null;
};

const KEY = "journal";
const VERSION_KEY = "journal-version";
// Version 1: { v: 1, items: Activity[] }. A later format must still read it.
const FORMAT = 1;
const MAX = 2000;
const actions: Record<ActivityAction, string> = {
  "coffre-export": "Coffre exporté",
  "coffre-ouvert": "Coffre ouvert",
  "ia-connectee": "Projet connecté à l’IA",
  "ia-deconnectee": "Projet déconnecté de l’IA",
  "mise-a-jour": "Mise à jour installée",
};
const hex32 = /^[0-9a-f]{32}$/;
const count = (n: unknown) =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1e7;

function valid(a: unknown): a is Activity {
  const x = a as Activity;
  return (
    !!x &&
    typeof x.at === "number" &&
    Number.isFinite(x.at) &&
    Object.hasOwn(actions, x.action) &&
    (x.project === undefined ||
      (typeof x.project === "string" && hex32.test(x.project))) &&
    (x.values === undefined || count(x.values)) &&
    (x.version === undefined ||
      (typeof x.version === "string" && /^[\w.+-]{1,32}$/.test(x.version)))
  );
}

/** Activities kept in a storage; unreadable entries are skipped. */
export function readActivities(storage: Storage = localStorage): Activity[] {
  try {
    const data = JSON.parse(storage.getItem(KEY) ?? "null") as {
      v?: unknown;
      items?: unknown;
    } | null;
    if (!data || data.v !== FORMAT || !Array.isArray(data.items)) return [];
    return data.items.filter(valid);
  } catch {
    return [];
  }
}

/** Adds an activity; a journal that cannot be written loses only it. */
export function logActivity(
  activity: Omit<Activity, "at"> & { at?: number },
  storage: Storage = localStorage,
) {
  const entry = { ...activity, at: activity.at ?? Date.now() };
  if (!valid(entry)) return;
  try {
    const items = [...readActivities(storage), entry].slice(-MAX);
    storage.setItem(KEY, JSON.stringify({ v: FORMAT, items }));
  } catch {
    // Storage full or unavailable: the action itself still happened.
  }
}

/**
 * Records an installed update once, at the first launch of a new version.
 * The very first launch only remembers the version.
 */
export function noteVersion(current: string, storage: Storage = localStorage) {
  try {
    const last = storage.getItem(VERSION_KEY);
    if (last === current) return;
    storage.setItem(VERSION_KEY, current);
    if (last) logActivity({ action: "mise-a-jour", version: current }, storage);
  } catch {
    // Unavailable storage: no entry.
  }
}

const formats: Record<string, string> = {
  pdf: "PDF",
  docx: "Word",
  xlsx: "Excel",
  txt: "Texte",
};
const formatLabel = (f: string) => formats[f] ?? f.toUpperCase().slice(0, 8);

/**
 * The journal rows, most recent first. Only dates, actions, project titles,
 * formats and counts: never a file name, a value or an excerpt.
 */
export function buildJournal(
  missions: Mission[],
  activities: Activity[],
  title: (m: Mission) => string,
): JournalRow[] {
  const byId = new Map(missions.map((m) => [m.id, m]));
  const rows: JournalRow[] = [];
  for (const m of missions)
    for (const e of m.events)
      rows.push({
        at: e.at,
        action: e.action === "copie" ? "Copie exportée" : "Réponse restituée",
        project: title(m),
        format: formatLabel(e.format),
        masked: e.action === "copie" ? e.values : null,
        restored: e.action === "restitution" ? e.values : null,
      });
  for (const a of activities) {
    const m = a.project ? byId.get(a.project) : undefined;
    rows.push({
      at: a.at,
      action: actions[a.action] + (a.version ? " (v" + a.version + ")" : ""),
      project: m ? title(m) : a.project ? "Projet non disponible" : "",
      format: "",
      masked: a.action === "coffre-export" ? (a.values ?? null) : null,
      restored: null,
    });
  }
  return rows.sort((a, b) => b.at - a.at);
}

// A cell a spreadsheet would run as a formula is kept as text.
function cell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[";\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

/** The journal as CSV for a French spreadsheet: `;`, UTF-8 with BOM. */
export function journalCsv(rows: JournalRow[]) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = (t: number) => {
    const d = new Date(t);
    return (
      d.getFullYear() +
      "-" +
      pad(d.getMonth() + 1) +
      "-" +
      pad(d.getDate()) +
      " " +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  };
  const lines = [
    "Date;Action;Projet;Format;Valeurs masquées;Codes restitués",
    ...rows.map((r) =>
      [
        date(r.at),
        r.action,
        r.project,
        r.format,
        r.masked === null ? "" : String(r.masked),
        r.restored === null ? "" : String(r.restored),
      ]
        .map(cell)
        .join(";"),
    ),
  ];
  return "﻿" + lines.join("\r\n") + "\r\n";
}
