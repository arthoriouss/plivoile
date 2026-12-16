import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Search } from "lucide-react";

export type Command = {
  id: string;
  group: string;
  label: string;
  // A second line: the project of a document, for instance.
  detail?: string;
  icon: ReactNode;
  keys?: string[];
  run: () => void;
};
type Props = {
  commands: Command[];
  onClose: () => void;
};
// Shown before anything is typed, then once filtered.
const FIRST = 6;
const MATCHED = 20;

// Case and accents ignored: "cloture" finds "Clôture".
export function fold(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
}
// Every word typed must appear in the label or its detail. Only titles and
// file names are searched, in memory: never document content or the vault.
export function filterCommands(commands: Command[], query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const limit = words.length ? MATCHED : FIRST;
  const counts = new Map<string, number>();
  return commands.filter((c) => {
    const text = fold(c.label + " " + (c.detail ?? ""));
    if (!words.every((w) => text.includes(w))) return false;
    const n = counts.get(c.group) ?? 0;
    counts.set(c.group, n + 1);
    return n < limit;
  });
}

export function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const shown = useMemo(
    () => filterCommands(commands, query),
    [commands, query],
  );
  const current = shown[Math.min(active, shown.length - 1)];
  // Focus goes back where it was, unless an action moved it elsewhere.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => {
      const now = document.activeElement;
      if (
        previous?.isConnected &&
        (!now || now === document.body || !now.isConnected)
      )
        previous.focus();
    };
  }, []);
  useEffect(() => {
    if (!current) return;
    document
      .getElementById(id + current.id)
      ?.scrollIntoView({ block: "nearest" });
  }, [current, id]);
  function choose(c: Command | undefined) {
    if (!c) return;
    onClose();
    c.run();
  }
  function keys(e: KeyboardEvent) {
    const n = shown.length;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!n) return;
      const i = Math.min(active, n - 1);
      setActive((i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Home" || e.key === "End") {
      if (!n) return;
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : n - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(current);
    } else if (e.key === "Tab") {
      // The search field is the dialog's only stop: focus stays inside.
      e.preventDefault();
      input.current?.focus();
    }
  }
  const groups = [...new Set(shown.map((c) => c.group))];
  return (
    <div
      className="overlay palette-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recherche"
        className="modal palette"
        onKeyDown={keys}
      >
        <label className="palette-search">
          <Search />
          <input
            ref={input}
            role="combobox"
            aria-label="Rechercher"
            aria-expanded="true"
            aria-controls={id + "list"}
            aria-autocomplete="list"
            aria-activedescendant={current ? id + current.id : undefined}
            placeholder="Rechercher une page, un projet, un document…"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
          />
          <kbd>Échap</kbd>
        </label>
        <div
          id={id + "list"}
          role="listbox"
          aria-label="Résultats"
          className="palette-list"
        >
          {groups.map((group) => (
            <div
              key={group}
              role="group"
              aria-labelledby={id + "g-" + group}
              className="palette-group"
            >
              <div
                id={id + "g-" + group}
                className="palette-heading"
                role="presentation"
              >
                {group}
              </div>
              {shown
                .filter((c) => c.group === group)
                .map((c) => (
                  <div
                    key={c.id}
                    id={id + c.id}
                    role="option"
                    aria-selected={c === current}
                    className="palette-option"
                    onPointerMove={() => setActive(shown.indexOf(c))}
                    onClick={() => choose(c)}
                  >
                    {c.icon}
                    <span className="palette-text">
                      <span className="palette-label">{c.label}</span>
                      {c.detail && (
                        <span className="palette-detail">{c.detail}</span>
                      )}
                    </span>
                    {c.keys && (
                      <span className="palette-keys" aria-hidden="true">
                        {c.keys.map((k) => (
                          <kbd key={k}>{k}</kbd>
                        ))}
                      </span>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
        {!shown.length && (
          <p className="palette-empty" role="status">
            Aucun résultat. La recherche porte sur les pages, les titres de
            projets et les noms de documents.
          </p>
        )}
        <footer className="palette-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> naviguer
          </span>
          <span>
            <kbd>Entrée</kbd> ouvrir
          </span>
          <span>
            <kbd>Échap</kbd> fermer
          </span>
        </footer>
      </div>
    </div>
  );
}
