import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type Tone = "info" | "error";

// How long an information stays when nobody points at it.
export const toastDelay = 8_000;

let host: HTMLElement | null = null;
// Inside .app, which holds the theme colours.
function stack() {
  const app = document.querySelector(".app") ?? document.body;
  if (!host || host.parentElement !== app) {
    host?.remove();
    host = document.createElement("div");
    host.className = "toasts";
    app.append(host);
  }
  return host;
}

/**
 * A message that floats at the bottom right instead of pushing the page
 * down. An error stays until it is closed; an information leaves after a
 * while, unless the pointer or the keyboard is on it. Escape closes it.
 */
export function Toast({
  message,
  tone = "info",
  role = tone === "error" ? "alert" : "status",
  onClose,
}: {
  message: string;
  tone?: Tone;
  role?: "status" | "alert";
  onClose: () => void;
}) {
  const [held, setHeld] = useState(false);
  // The page renders often: the delay starts again only for a new message.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (tone === "error" || held) return;
    const timer = setTimeout(() => close.current(), toastDelay);
    return () => clearTimeout(timer);
  }, [message, tone, held]);
  return createPortal(
    <div
      className={"toast " + tone}
      role={role}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <p>{message}</p>
      <button className="icon-button" onClick={onClose} aria-label="Fermer">
        <X />
      </button>
    </div>,
    stack(),
  );
}
