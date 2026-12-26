import { useEffect, useRef, useState } from "react";
import { Copy, Users, X } from "lucide-react";
export type Panel = "help" | "share" | "clear";

const shortcuts = [
  ["Select / pan", "V / H"],
  ["Pencil / line", "P / L"],
  ["Rectangle / text", "R / T"],
  ["Select multiple", "Shift + click or drag a box"],
  ["Select all", "Ctrl / ⌘ + A"],
  ["Undo / redo", "Ctrl / ⌘ + Z / Shift Z"],
  ["Delete selection", "Delete"],
  ["Pan", "Space + drag or scroll"],
  ["Zoom", "Ctrl / ⌘ + scroll"],
  ["Fit drawing", "F"],
  ["Ignore snapping", "Hold Alt"],
  ["Cancel / return to select", "Esc"],
];

type Props = {
  panel: Panel;
  close: () => void;
  start: () => void;
  clear: () => void;
  room: string;
  connected: boolean;
  error: string;
};

export function Dialog({
  panel,
  close,
  clear,
  start,
  room,
  connected,
  error,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState("Copy link");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
    } catch {
      link.current?.select();
      setLabel("Select and copy");
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      aria-labelledby="panel-title"
    >
      <section>
        <button className="close" onClick={close} aria-label="Close">
          <X />
        </button>
        <h2 id="panel-title">
          {panel === "help"
            ? "Keyboard shortcuts"
            : panel === "clear"
              ? "Clear this board?"
              : room
                ? "Live room"
                : "Share a live copy"}
        </h2>
        {panel === "help" &&
          shortcuts.map(([action, key]) => (
            <div className="shortcut" key={action}>
              <span>{action}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        {panel === "help" && (
          <p className="note credit">
            Made by Krishnaraj Irkal ·{" "}
            <a href="https://github.com/Krishnaraj-Irkal" target="_blank" rel="noreferrer">
              GitHub
            </a>{" "}
            ·{" "}
            <a href="https://www.linkedin.com/in/YOUR-LINKEDIN-ID" target="_blank" rel="noreferrer">
              LinkedIn
            </a>
          </p>
        )}
        {panel === "clear" && (
          <>
            <p>
              This removes every shape{room ? " for everyone in the room" : ""}.
              You can undo this change.
            </p>
            <footer>
              <button className="outline" onClick={close}>
                Cancel
              </button>
              <button className="primary red" onClick={clear}>
                Clear board
              </button>
            </footer>
          </>
        )}
        {panel === "share" && (
          <>
            {!room ? (
              <p>
                Start a shared copy on this server. Your personal board stays
                separate. Anyone with the link and access to this server can
                edit the copy.
              </p>
            ) : connected ? (
              <>
                <p>
                  Open this link in another tab to draw together. Anyone who can
                  reach this server and has the link can edit.
                </p>
                <input
                  readOnly
                  aria-label="Room link"
                  ref={link}
                  value={location.href}
                  onFocus={(e) => e.target.select()}
                />
              </>
            ) : (
              <p>{error || "Connecting to the room..."}</p>
            )}
            <p className="note">
              Local demo links work on this computer. Rooms expire 30 minutes
              after everyone leaves or when the server stops. Export a copy to
              keep it.
            </p>
            <footer>
              {!room ? (
                <button className="primary" onClick={start}>
                  <Users />
                  Start live room
                </button>
              ) : connected ? (
                <button className="primary" onClick={copy}>
                  <Copy />
                  {label}
                </button>
              ) : null}
            </footer>
          </>
        )}
      </section>
    </dialog>
  );
}
