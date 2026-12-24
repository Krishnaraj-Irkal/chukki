import { useEffect, useRef, useState } from "react";
import type { Board } from "../types/canvas";
import {
  applyPatch,
  emptyBoard,
  inverse,
  isPatch,
  readSaved,
  serialize,
  STORAGE_KEY,
  type Patch,
} from "../utils/board";
import { origin } from "../utils/geometry";

function restore() {
  try {
    return { ...readSaved(localStorage.getItem(STORAGE_KEY)), error: "" };
  } catch {
    return {
      board: emptyBoard(),
      view: origin,
      error: "Could not restore this board. Saving is paused.",
    };
  }
}

export function useHistory() {
  const [initial] = useState(restore);
  const [board, setBoard] = useState(initial.board);
  const [view, setView] = useState(initial.view);
  const [error, setError] = useState(initial.error);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const current = useRef(initial.board);
  const history = useRef<{ past: Patch[]; future: Patch[] }>({
    past: [],
    future: [],
  });

  function display(next: Board) {
    current.current = next;
    setBoard(next);
    setCanUndo(history.current.past.length > 0);
    setCanRedo(history.current.future.length > 0);
  }

  useEffect(() => {
    if (initial.error || (board === initial.board && view === initial.view))
      return;
    const saved = false;
    function save() {
      if (saved) return;
      try {
        localStorage.setItem(STORAGE_KEY, serialize(board, view));
      } catch {
        setError("Storage unavailable. Export a copy before leaving.");
      }
    }
    const timer = window.setTimeout(save, 180);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [board, view, initial]);

  function commit(patch: Patch, mode: "edit" | "undo" | "redo" = "edit") {
    if (
      !patch.put.length &&
      !patch.remove.length &&
      (!patch.title || patch.title === current.current.title)
    )
      return;
    const next = applyPatch(current.current, patch);
    if (!isPatch(patch) || next.shapes.length > 10000) {
      setError("Drawing limit reached. Export your work.");
      return;
    }
    const h = history.current;
    const reverse = inverse(current.current, patch);
    if (mode === "undo") h.past.pop();
    if (mode === "redo") h.future.pop();
    if (mode === "edit") h.future = [];
    const stack = mode === "undo" ? h.future : h.past;
    stack.push(reverse);
    if (stack.length > 100) stack.shift();
    display(next);
  }

  function undo() {
    const patch = history.current.past.at(-1);
    if (patch) commit(patch, "undo");
  }

  function redo() {
    const patch = history.current.future.at(-1);
    if (patch) commit(patch, "redo");
  }
  return {
    board,
    view,
    setView,
    commit,
    undo,
    redo,
    canUndo,
    canRedo,
    error,
  };
}
