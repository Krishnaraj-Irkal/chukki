import { useEffect, useRef, useState } from "react";
import type { Board } from "../types/canvas";
import {
  applyPatch,
  discardConflicts,
  emptyBoard,
  inverse,
  isBoard,
  isPatch,
  readSaved,
  serialize,
  STORAGE_KEY,
  type Patch,
} from "../utils/board";
import { fitView, origin } from "../utils/geometry";

function restore(room: string) {
  try {
    if (!room)
      return { ...readSaved(localStorage.getItem(STORAGE_KEY)), error: "" };
  } catch {
    return {
      board: emptyBoard(),
      view: origin,
      error: "Could not restore this board. Saving is paused.",
    };
  }
  return { board: emptyBoard(), view: origin, error: "" };
}
export type Session = { room: string; seed?: Board };

export function useHistory({ room, seed }: Session) {
  const [initial] = useState(() => restore(room));
  const [board, setBoard] = useState(initial.board);
  const [view, setView] = useState(initial.view);
  const [error, setError] = useState(initial.error);
  const [count, setCount] = useState(0);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const current = useRef(initial.board);
  const history = useRef<{ past: Patch[]; future: Patch[] }>({
    past: [],
    future: [],
  });
  const queue = useRef<Patch[]>([]);

  function display(next: Board) {
    current.current = next;
    setBoard(next);
    setCanUndo(history.current.past.length > 0);
    setCanRedo(history.current.future.length > 0);
    setPending(queue.current.length);
  }

  useEffect(() => {
    if (
      room ||
      initial.error ||
      (board === initial.board && view === initial.view)
    )
      return;
    // Debounce view changes and flush the most recent state when leaving the page.
    let saved = false;
    function save() {
      if (saved) return;
      try {
        localStorage.setItem(STORAGE_KEY, serialize(board, view));
        saved = true;
        setError("");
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
  }, [board, view, room, initial]);

  useEffect(() => {
    if (!room) return;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      protocol + "//" + location.host + "/chukki-live/" + room,
    );
    socket.current = ws;
    let confirmed = emptyBoard();
    ws.onopen = () => ws.send(JSON.stringify({ type: "join", seed }));
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "count") {
        setCount(data.count);
        return;
      }
      if (data.type === "board" && isBoard(data.board)) {
        confirmed = data.board;
        setView(fitView(confirmed.shapes, innerWidth, innerHeight));
        setConnected(true);
      } else if (data.type === "ack") {
        const accepted = queue.current.shift();
        if (accepted) confirmed = applyPatch(confirmed, accepted);
      } else if (data.type === "edit" && isPatch(data.patch)) {
        confirmed = applyPatch(confirmed, data.patch);
        const h = history.current;
        h.past = discardConflicts(h.past, data.patch);
        h.future = discardConflicts(h.future, data.patch);
      } else return;
      display(queue.current.reduce(applyPatch, confirmed));
    };
    ws.onclose = (event) => {
      setConnected(false);
      setError(event.reason || "Connection lost. Rejoin or export your copy.");
    };
    return () => {
      ws.onclose = ws.onopen = ws.onmessage = null;
      ws.close();
    };
  }, [room, seed]);

  function commit(patch: Patch, mode: "edit" | "undo" | "redo" = "edit") {
    if (room && (!connected || socket.current?.readyState !== WebSocket.OPEN))
      return;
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
    if (room) {
      queue.current.push(patch);
      socket.current?.send(JSON.stringify({ type: "edit", patch }));
    }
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
  function flush() {
    if (!room && !initial.error) {
      try {
        localStorage.setItem(STORAGE_KEY, serialize(current.current, view));
        return true;
      } catch {
        setError("Save failed. Export a copy before sharing.");
      }
    }
    return false;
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
    count,
    connected,
    pending,
    flush,
  };
}