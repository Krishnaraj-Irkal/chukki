import { useEffect, useRef, useState } from "react";
import { BoardControls } from "./components/BoardControls";
import { Toolbar, StyleBar } from "./components/Toolbar";
import { Header } from "./components/Header";
import { Dialog, type Panel } from "./components/Dialog";
import { Welcome } from "./components/Welcome";
import { useCanvas } from "./hooks/useCanvas";
import { useHistory, type Session } from "./hooks/useHistory";
import { lineHeight, textFont } from "./utils/createElement";
import { newSecret } from "./utils/encryption";
import { example } from "./utils/example";
import { origin, toScreen } from "./utils/geometry";
import { roomId } from "./utils/roomLink.ts";
import "./App.css";

function Editor({ session, switchTo }: { session: Session; switchTo: (s: Session) => void }) {
  const { room, viewOnly = false, secret = "" } = session;
  const history = useHistory(session);
  const { board, view, commit, connected, error } = history;
  const locked = !!room && (!connected || viewOnly);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ui = useCanvas(history, locked, canvasRef);
  const { tool, editing } = ui;
  const [panel, setPanel] = useState<Panel | null>(session.seed ? "share" : null);
  const [snapOpen, setSnapOpen] = useState(false);
  const position = editing && toScreen({ x: editing.x1, y: editing.y1 }, view);
  const showStyle = ui.selection.length > 0 || (tool !== "hand" && tool !== "selection");

  useEffect(() => {
    document.title = board.title + " · Chukki";
  }, [board.title]);

  function loadExample() {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || board.shapes.length) return;
    const next = example(ctx);
    commit({ put: next.shapes, remove: [], title: next.title });
    ui.fit(next.shapes);
  }
  function clear() {
    setPanel(null);
    ui.chooseTool("selection");
    commit({ remove: board.shapes.map((s) => s.id), put: [] });
    history.setView(origin);
  }

  return (
    <main
      onPointerDownCapture={(e) => {
        if (!(e.target as Element).closest("[data-menu]")) setSnapOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setSnapOpen(false);
      }}
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Drawing board"
        style={{ cursor: ui.cursor }}
        {...ui.events}
      >
        Drawing board
      </canvas>
      {!board.shapes.length && !editing && tool === "selection" && !room && (
        <Welcome openExample={loadExample} />
      )}
      {editing && position && (
        <textarea
          className="text-editor"
          aria-label="Edit text"
          autoFocus
          defaultValue={editing.text}
          maxLength={10000}
          style={{
            top: position.y,
            left: position.x,
            font: textFont(editing.width),
            lineHeight: lineHeight(editing.width) + "px",
            color: editing.color,
            transform: "scale(" + view.scale + ")",
          }}
          onBlur={(e) => ui.saveText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") ui.cancelText();
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.blur();
          }}
        />
      )}
      <Header
        fit={() => ui.fit()}
        board={board}
        room={room}
        connected={connected}
        count={history.count}
        pending={history.pending}
        error={error}
        viewOnly={viewOnly}
        share={() => setPanel("share")}
        leave={() => switchTo({ room: "" })}
        rename={(title) => commit({ title, put: [], remove: [] })}
        clear={() => setPanel("clear")}
      />
      {!locked && <Toolbar tool={tool} onToolChange={ui.chooseTool} />}
      {!locked && showStyle && !editing && (
        <StyleBar
          style={ui.activeStyle}
          change={ui.changeStyle}
          count={ui.selection.length}
          remove={ui.remove}
        />
      )}
      <BoardControls
        scale={view.scale}
        zoom={ui.zoom}
        fit={() => ui.fit()}
        step={ui.step}
        undo={history.canUndo && !locked}
        redo={history.canRedo && !locked}
        snap={ui.snap}
        setSnap={ui.setSnap}
        showSnap={snapOpen}
        toggleSnap={() => setSnapOpen(!snapOpen)}
        help={() => setPanel("help")}
      />
      {error && (
        <div className="alert" role="alert">
          {error}
          {room && <button onClick={() => location.reload()}>Rejoin</button>}
        </div>
      )}
      {panel && (
        <Dialog
          panel={panel}
          close={() => setPanel(null)}
          clear={clear}
          connected={connected}
          error={error}
          room={room}
          viewOnly={viewOnly}
          secret={secret}
          start={async () => {
            if (!history.flush()) return setPanel(null);
            const creatorKey = crypto.randomUUID();
            const room = await roomId(creatorKey);
            switchTo({ room, seed: board, creatorKey, secret: newSecret() });
          }}
        />
      )}
    </main>
  );
}

function readSession(): Session {
  const [, kind, room, secret] =
    location.hash.match(
      /^#(room|view)=([a-f0-9-]{36}|[a-f0-9]{64})(?:\.([\w-]{43}))?$/,
    ) ?? [];
  return { room: room ?? "", viewOnly: kind === "view", secret };
}

export default function App() {
  const [session, setSession] = useState<Session>(readSession);
  useEffect(() => {
    function onRoomLink() {
      setSession(readSession());
    }
    window.addEventListener("hashchange", onRoomLink);
    return () => window.removeEventListener("hashchange", onRoomLink);
  }, []);
  function switchTo(next: Session) {
    history.replaceState(
      null,
      "",
      location.pathname + location.search + (next.room ? "#room=" + next.room + "." + next.secret : ""),
    );
    setSession(next);
  }
  return <Editor key={session.room} session={session} switchTo={switchTo} />;
}