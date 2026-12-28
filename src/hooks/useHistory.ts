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
export type Session = {
  room: string;
  viewOnly?: boolean;
  seed?: Board;
  /** Proves that this browser created the room. Never part of a link. */
  creatorKey?: string;
};

export function useHistory({ room, viewOnly, seed, creatorKey }: Session) {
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
    const url =
      (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/chukki-live/" +
      (viewOnly ? "view/" : "") +
      room;
    let ws: WebSocket;
    let confirmed = emptyBoard();
    let joined = false;
    let failures = 0;
    let heard = 0;
    let retry = 0;

    function connect() {
      ws = new WebSocket(url);
      socket.current = ws;
      heard = Date.now();
      // Only the first join may create the room.
      ws.onopen = () =>
        ws.send(
          JSON.stringify(
            joined ? { type: "join" } : { type: "join", seed, key: creatorKey },
          ),
        );
      ws.onmessage = (event) => {
        heard = Date.now();
        if (event.data !== "pong") receive(JSON.parse(event.data));
      };
      ws.onclose = (event) => lost(event.code, event.reason);
    }

    function receive(data: Record<string, unknown>) {
      if (data.type === "count") {
        setCount(Number(data.count));
        return;
      }
      const h = history.current;
      if (data.type === "board" && isBoard(data.board)) {
        confirmed = data.board;
        if (joined) {
          // Others may have edited while we were away, so old undo steps are unsafe.
          h.past = [];
          h.future = [];
          for (const patch of queue.current)
            ws.send(JSON.stringify({ type: "edit", patch }));
        } else setView(fitView(confirmed.shapes, innerWidth, innerHeight));
        joined = true;
        failures = 0;
        setConnected(true);
        setError("");
      } else if (data.type === "ack") {
        const accepted = queue.current.shift();
        if (accepted) confirmed = applyPatch(confirmed, accepted);
      } else if (data.type === "edit" && isPatch(data.patch)) {
        confirmed = applyPatch(confirmed, data.patch);
        h.past = discardConflicts(h.past, data.patch);
        h.future = discardConflicts(h.future, data.patch);
      } else return;
      display(queue.current.reduce(applyPatch, confirmed));
    }

    function drop() {
      ws.onclose = ws.onopen = ws.onmessage = null;
      ws.close();
    }

    function lost(code: number, reason: string) {
      drop();
      setConnected(false);
      // 1008 and 1009 mean the room refused us, so trying again will not help.
      if (code === 1008 || code === 1009) {
        setError(reason || "The room closed this connection.");
      } else if (failures >= 6) {
        setError("Connection lost. Rejoin or export your copy.");
      } else {
        setError("Connection lost. Reconnecting...");
        retry = window.setTimeout(connect, 1000 * 2 ** failures++);
      }
    }

    connect();
    let asked = 0;
    const heartbeat = window.setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (asked > heard) return lost(1006, "");
      asked = Date.now();
      ws.send("ping");
    }, 30_000);
    return () => {
      clearInterval(heartbeat);
      clearTimeout(retry);
      drop();
    };
  }, [room, viewOnly, seed, creatorKey]);

  function commit(patch: Patch, mode: "edit" | "undo" | "redo" = "edit") {
    if (viewOnly) return;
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