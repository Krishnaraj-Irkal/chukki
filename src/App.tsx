import { useEffect, useRef, useState } from "react";
import { BoardControls } from "./components/BoardControls";
import { Toolbar, StyleBar } from "./components/Toolbar";
import { Dialog, type Panel } from "./components/Dialog";
import { useCanvas } from "./hooks/useCanvas";
import { useHistory } from "./hooks/useHistory";
import { lineHeight, textFont } from "./utils/createElement";
import { origin, toScreen } from "./utils/geometry";
import "./App.css";
import { Welcome } from "./components/Welcome";
import { example } from "./utils/example";


export default function App() {
  const history = useHistory();
  const { board, view, commit, error } = history;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ui = useCanvas(history, false, canvasRef);
  const { tool, editing } = ui;
  const [panel, setPanel] = useState<Panel | null>(null);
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
      {!board.shapes.length && !editing && tool === "selection" && (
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
      <header>
        <div className="brand"><img src="/favicon.svg" width="34" height="34" alt="" /><span>Chukki</span></div>
        <span>{board.title}</span>
        <button className="outline" onClick={() => setPanel("clear")} disabled={!board.shapes.length}>Clear</button>
      </header>
      <Toolbar tool={tool} onToolChange={ui.chooseTool} />
      {showStyle && !editing && (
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
        undo={history.canUndo}
        redo={history.canRedo}
        snap={ui.snap}
        setSnap={ui.setSnap}
        showSnap={snapOpen}
        toggleSnap={() => setSnapOpen(!snapOpen)}
        help={() => setPanel("help")}
      />
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {panel && (
        <Dialog
          panel={panel}
          close={() => setPanel(null)}
          clear={clear}
        />
      )}
    </main>
  )
}