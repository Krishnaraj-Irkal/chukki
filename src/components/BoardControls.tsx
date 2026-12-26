import { Check, CircleHelp, Magnet, Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import type { Snap } from "../types/canvas";
import { Socials } from "./Socials";

type Props = {
  scale: number;
  zoom: (scale: number) => void;
  fit: () => void;
  step: (back: boolean) => void;
  undo: boolean;
  redo: boolean;
  snap: Snap;
  setSnap: (s: Snap) => void;
  showSnap: boolean;
  toggleSnap: () => void;
  help: () => void;
};

export function BoardControls({
  scale,
  zoom,
  fit,
  step,
  undo,
  redo,
  snap,
  setSnap,
  showSnap,
  toggleSnap,
  help,
}: Props) {
  return (
    <>
      <div className="bottom left">
        <div className="panel">
          <button
            aria-label="Undo"
            data-tip="Undo (Ctrl / Cmd Z)"
            disabled={!undo}
            onClick={() => step(true)}
          >
            <Undo2 />
          </button>
          <button
            aria-label="Redo"
            data-tip="Redo (Ctrl/ Cmd Shift Z)"
            disabled={!redo}
            onClick={() => step(false)}
          >
            <Redo2 />
          </button>
        </div>
        <div className="panel zoom">
          <button
            aria-label="Zoom out"
            data-tip="Zoom out"
            disabled={scale <= 0.1}
            onClick={() => zoom(scale / 1.2)}
          >
            <Minus />
          </button>
          <button
            className="percent"
            aria-label="Reset zoom"
            data-tip="Reset zoom"
            onClick={() => zoom(1)}
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            aria-label="Zoom in"
            data-tip="Zoom in"
            disabled={scale >= 20}
            onClick={() => zoom(scale * 1.2)}
          >
            <Plus />
          </button>
          <i />
          <button
            aria-label="Fit drawing"
            data-tip="Fit drawing (F)"
            onClick={fit}
          >
            <Maximize size={17} />
          </button>
        </div>
      </div>
      <div className="bottom right">
        <div className="anchor" data-menu="">
          <button
            className="panel snap"
            aria-label="Snapping options"
            aria-expanded={showSnap}
            onClick={toggleSnap}
          >
            <Magnet className={snap.shapes || snap.grid ? "violet" : ""} />
            <span>Snap</span>
          </button>
          {showSnap && (
            <div className="menu snap-menu">
              <strong>Snap to</strong>
              {(["shapes", "grid"] as const).map((k) => (
                <button
                  key={k}
                  role="checkbox"
                  aria-checked={snap[k]}
                  onClick={() => setSnap({ ...snap, [k]: !snap[k] })}
                >
                  {k === "grid" ? "Grid" : "Shape edges & centres"}
                  {snap[k] && <Check size={16} className="violet" />}
                </button>
              ))}
              <small>Hold Alt to move freely.</small>
            </div>
          )}
        </div>
        <button
          className="panel help"
          aria-label="Keyboard shortcuts"
          data-tip="Keyboard shortcuts"
          onClick={help}
        >
          <CircleHelp size={20} />
        </button>
        <Socials />
      </div>
    </>
  )
}