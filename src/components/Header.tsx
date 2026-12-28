import { useEffect, useState } from "react";
import type { Board } from "../types/canvas";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  FileCode2,
  FileImage,
  ImageDown,
  LoaderCircle,
  Maximize,
  PenLine,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { download } from "../utils/exportBoard";

type Props = {
  board: Board;
  error: string;
  room: string;
  connected: boolean;
  count: number;
  pending: number;
  share?: () => void;
  leave: () => void;
  rename: (title: string) => void;
  clear: () => void;
  fit: () => void;
  viewOnly: boolean;
};

export function Header({
  board,
  error,
  room,
  connected,
  viewOnly,
  count,
  pending,
  share,
  leave,
  rename,
  clear,
  fit,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState<"board" | "export" | null>(null);
  const [failed, setFailed] = useState(false);
  const locked = !!room && (!connected || viewOnly);

  useEffect(() => {
    if (!menu) return;
    function dismiss(e: PointerEvent) {
      if (!(e.target as Element).closest("[data-header-menu]")) setMenu(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenu(null);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [menu]);

  async function save(format: "png" | "svg") {
    setFailed(false);
    try {
      await download(board, format);
      setMenu(null);
    } catch {
      setFailed(true);
    }
  }

  return (
    <header>
      <div className="brand">
        <img src="/favicon.svg" alt="" width="34" height="34" />
        <span>Chukki</span>
      </div>
      <i />
      {editing ? (
        <input
          className="title"
          aria-label="Board title"
          defaultValue={board.title}
          autoFocus
          maxLength={80}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => {
            rename(e.target.value.trim() || board.title);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.currentTarget.value = board.title;
              e.currentTarget.blur();
            }
          }}
        />
      ) : (
        <div className="anchor board-title" data-header-menu="">
            <button
            className="title"
              aria-label={"Board options, " + board.title}
            aria-expanded={menu === "board"}
            onClick={() => setMenu(menu === "board" ? null : "board")}
          >
            <span>{board.title}</span>
            <ChevronDown size={15} />
          </button>
          {menu === "board" && (
            <div className="menu board-menu">
              <button
                  disabled={locked}
                onClick={() => {
                  setMenu(null);
                  setEditing(true);
                }}
              >
                <PenLine />
                  Rename board
              </button>
              <button
                disabled={!board.shapes.length}
                onClick={() => {
                  setMenu(null);
                  fit();
                }}
              >
                <Maximize />
                Fit drawing
              </button>
              <hr />
              <button
                  disabled={!board.shapes.length || locked}
                className="danger"
                onClick={() => {
                  setMenu(null);
                  clear();
                }}
              >
                <Trash2 />
                  Clear board
              </button>
            </div>
          )}
        </div>
      )}
      <div className="actions">
        {!error && (
          <div className="status" role="status">
            {room ? (
              connected ? (
                <Users size={16} />
              ) : (
                <LoaderCircle size={16} />
              )
            ) : (
              <Check size={15} />
            )}
            <span>
              {room
                ? connected
                  ? pending
                    ? "Syncing..."
                    : viewOnly
                      ? "View only"
                    : count + " online"
                  : "Connecting..."
                : "Saved locally"}
            </span>
          </div>
        )}
        {!!room && (
          <button
            className="leave"
            title="Return to my board"
            aria-label="Return to my board"
            onClick={leave}
          >
            <ArrowLeft />
            <span>Leave</span>
          </button>
        )}
        {share && <button className="outline share" aria-label="Share" onClick={share}>
          <Share2 size={17} />
          <span>Share</span>
        </button>}
        <div className="anchor" data-header-menu="">
          <button
            className="primary"
            aria-label="Export"
            aria-expanded={menu === "export"}
            onClick={() => setMenu(menu === "export" ? null : "export")}
          >
            <Download size={17} />
            <span>Export</span>
            <ChevronDown size={14} />
          </button>
          {menu === "export" && (
            <div className="menu export">
              <strong>
                <ImageDown size={16} />
                Export drawing
              </strong>
              <button
                disabled={!board.shapes.length}
                onClick={() => save("png")}
              >
                <FileImage />
                PNG image
              </button>
              <button
                disabled={!board.shapes.length}
                onClick={() => save("svg")}
              >
                <FileCode2 />
                SVG vector
              </button>
              {!board.shapes.length && <small>Draw something to export.</small>}
              {failed && (
                <small role="alert">Export failed. Try another format.</small>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
