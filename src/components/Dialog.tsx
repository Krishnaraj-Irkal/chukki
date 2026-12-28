import { useEffect, useRef, useState } from "react";
import { Copy, Eye, Users, X } from "lucide-react";
import { viewId } from "../utils/roomLink.ts";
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
  viewOnly: boolean;
  secret: string;
  connected: boolean;
  error: string;
};

export function Dialog({
  panel,
  close,
  clear,
  start,
  room,
  viewOnly,
  secret,
  connected,
  error,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editField = useRef<HTMLInputElement>(null);
  const viewField = useRef<HTMLInputElement>(null);
  const [viewLink, setViewLink] = useState("");
  const [copied, setCopied] = useState({ link: "", label: "" });
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!room) return;
    let active = true;
    const base = location.href.split("#")[0] + "#view=";
    Promise.resolve(viewOnly ? room : viewId(room)).then((id) => {
      if (active) setViewLink(base + id + "." + secret);
    });
    return () => {
      active = false;
    };
  }, [room, viewOnly, secret]);

  async function copy(field: HTMLInputElement | null) {
    if (!field) return;
    try {
      await navigator.clipboard.writeText(field.value);
      setCopied({ link: field.value, label: "Copied" });
    } catch {
      field.select();
      setCopied({ link: field.value, label: "Select and copy" });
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
            <a href="https://www.linkedin.com/in/krishnaraj-irkal" target="_blank" rel="noreferrer">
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
                Everything on your board, including parts you can't see right
                now, will be copied to a live room. Your personal board stays
                separate.
              </p>
            ) : connected ? (
              <>
                  {!viewOnly && (
                    <>
                      <p>Edit link: people can draw, change and erase.</p>
                      <input
                        readOnly
                        aria-label="Room link"
                        ref={editField}
                        value={location.href}
                        onFocus={(e) => e.target.select()}
                      />
                    </>
                  )}
                  <p>View-only link: people can watch, but not change anything.</p>
                  <input
                    readOnly
                    aria-label="View-only link"
                    ref={viewField}
                    value={viewLink}
                  onFocus={(e) => e.target.select()}
                />
              </>
            ) : (
              <p>{error || "Connecting to the room..."}</p>
            )}
            <p className="note">
              Links can be forwarded, so give the edit link only to people you
              trust. Rooms are deleted about 30 minutes after
              everyone leaves. Export a copy to keep it.
            </p>
            <footer>
              {!room ? (
                <button className="primary" onClick={start}>
                  <Users />
                  Start live room
                </button>
              ) : connected ? (
                  <>
                    <button
                      className="outline"
                      disabled={!viewLink}
                      onClick={() => copy(viewField.current)}
                    >
                      <Eye />
                      {copied.link === viewLink && copied.label
                        ? copied.label
                        : "Copy view-only link"}
                    </button>
                    {!viewOnly && (
                      <button
                        className="primary"
                        onClick={() => copy(editField.current)}
                      >
                        <Copy />
                        {copied.link === location.href && copied.label
                          ? copied.label
                          : "Copy edit link"}
                      </button>
                    )}
                  </>
              ) : null}
            </footer>
          </>
        )}
      </section>
    </dialog>
  );
}
