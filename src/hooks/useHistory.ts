import { useEffect, useRef, useState } from "react";
import type { Board } from "../types/canvas";
import {
  applyChecked,
  applyPatch,
  byteSize,
  discardConflicts,
  emptyBoard,
  inverse,
  isBoard,
  isPatch,
  MAX_BYTES,
  readSaved,
  serialize,
  STORAGE_KEY,
  type Patch,
} from "../utils/board";
import { createCipher, isSecret } from "../utils/encryption";
import { fitView, origin } from "../utils/geometry";

function restore(room: string, secret?: string) {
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
  const error = isSecret(secret)
    ? ""
    : "This link is incomplete. Ask for a new one.";
  return { board: emptyBoard(), view: origin, error };
}
/** Midnight UTC, when Cloudflare's free limits restart, in local time. */
function resetTime() {
  return new Date(new Date().setUTCHours(24, 0, 0, 0)).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export type Session = {
  room: string;
  viewOnly?: boolean;
  seed?: Board;
  /** Proves that this browser created the room. Never part of a link. */
  creatorKey?: string;
  /** Unlocks the board. In both links, but never sent to the server. */
  secret?: string;
};

export function useHistory({
  room,
  viewOnly,
  seed,
  creatorKey,
  secret,
}: Session) {
  const [initial] = useState(() => restore(room, secret));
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
  const transmit = useRef<(patch: Patch) => void>(null);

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
    if (!room || !isSecret(secret)) return;
    const cipher = createCipher(secret);
    const url =
      (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/chukki-live/" +
      (viewOnly ? "view/" : "") +
      room;
    let ws: WebSocket | undefined;
    let confirmed = emptyBoard();
    let joined = false;
    let failures = 0;
    let heard = 0;
    let retry = 0;
    let work = Promise.resolve();

    // Scrambling takes a moment, so tasks wait in line to keep edits in order.
    function run(task: (from: WebSocket) => Promise<void>) {
      const from = ws;
      work = work.then(async () => {
        try {
          if (from && from === ws) await task(from);
        } catch {
          if (from === ws)
            lost(1008, "Could not unlock this room. Check that the link is complete.");
        }
      });
    }
    function post(create: () => Promise<object>) {
      run(async (from) => {
        const text = JSON.stringify(await create());
        if (from === ws && from.readyState === WebSocket.OPEN) from.send(text);
      });
    }
    const sendEdit = (patch: Patch) =>
      post(async () => ({ type: "edit", data: await cipher.seal("edit", patch) }));

    function connect() {
      ws = new WebSocket(url);
      socket.current = ws;
      transmit.current = sendEdit;
      heard = Date.now();
      ws.onopen = () =>
        post(async () => {
          // Only the first join may create the room.
          if (joined || !seed) return { type: "join" };
          const data = await cipher.seal("board", seed);
          return { type: "join", data, key: creatorKey };
        });
      ws.onmessage = (event) => {
        heard = Date.now();
        if (event.data !== "pong")
          run((from) => receive(JSON.parse(event.data), from));
      };
      ws.onclose = (event) => lost(event.code, event.reason);
    }

    async function openEdit(data: unknown) {
      try {
        return await cipher.open("edit", data);
      } catch {
        return undefined; // Skipped by everyone, like any other broken edit.
      }
    }

    async function receive(data: Record<string, unknown>, from: WebSocket) {
      if (data.type === "count") {
        setCount(Number(data.count));
        return;
      }
      const h = history.current;
      if (data.type === "board" && Array.isArray(data.edits)) {
        const start = await cipher.open("board", data.board);
        if (!isBoard(start)) throw new Error("Invalid board");
        let next: Board = start;
        for (const edit of data.edits)
          next = applyChecked(next, await openEdit(edit)) ?? next;
        if (from !== ws) return;
        confirmed = next;
        if (joined) {
          // Others may have edited while we were away, so old undo steps are unsafe.
          h.past = [];
          h.future = [];
          queue.current.forEach(sendEdit);
        } else setView(fitView(confirmed.shapes, innerWidth, innerHeight));
        joined = true;
        failures = 0;
        setConnected(true);
        setError("");
      } else if (data.type === "ack") {
        confirmed = applyChecked(confirmed, queue.current.shift()) ?? confirmed;
        if (typeof data.tidy === "number") {
          // The stored list of edits is long, so replace it with a fresh board.
          const board = confirmed;
          post(async () => ({
            type: "tidy",
            seq: data.tidy,
            data: await cipher.seal("board", board),
          }));
        }
      } else if (data.type === "edit") {
        const patch = await openEdit(data.data);
        const next = applyChecked(confirmed, patch);
        if (from !== ws || !next || !isPatch(patch)) return;
        confirmed = next;
        h.past = discardConflicts(h.past, patch);
        h.future = discardConflicts(h.future, patch);
      } else return;
      display(queue.current.reduce(applyPatch, confirmed));
    }

    function drop() {
      if (!ws) return;
      ws.onclose = ws.onopen = ws.onmessage = null;
      ws.close();
      ws = undefined;
    }

    function lost(code: number, reason: string) {
      drop();
      setConnected(false);
      // 1008 and 1009 mean the room refused us, so trying again will not help.
      if (code === 4001) {
        setError(
          `Live rooms are paused until ${resetTime()} because today's free limit is used up. You can still export this board.`,
        );
      } else if (code === 1008 || code === 1009) {
        setError(reason || "The room closed this connection.");
      } else if (failures >= 6) {
        setError(
          joined
            ? "Connection lost. Rejoin or export your copy."
            : `Could not reach the room. Check your internet, or try again after ${resetTime()}, when the free daily limit restarts.`,
        );
      } else {
        setError("Connection lost. Reconnecting...");
        retry = window.setTimeout(connect, 1000 * 2 ** failures++);
      }
    }

    connect();
    let asked = 0;
    const heartbeat = window.setInterval(() => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      if (asked > heard) return lost(1006, "");
      asked = Date.now();
      ws.send("ping");
    }, 30_000);
    return () => {
      clearInterval(heartbeat);
      clearTimeout(retry);
      drop();
    };
  }, [room, viewOnly, seed, creatorKey, secret]);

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
    if (
      !applyChecked(current.current, patch) ||
      (room && byteSize(next) > MAX_BYTES)
    ) {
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
      transmit.current?.(patch);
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