import { useRef } from "react";
import { BoardControls } from "./components/BoardControls";
import { StyleBar, Toolbar } from "./components/Toolbar";
import { useCanvas } from "./hooks/useCanvas";
import { useHistory } from "./hooks/useHistory";
import { lineHeight, textFont } from "./utils/createElement";
import { toScreen } from "./utils/geometry";
import "./App.css";

export default function App() {
  const history = useHistory();
  const { view, error } = history;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ui = useCanvas(history, false, canvasRef);
  const { tool, editing } = ui;
  const position = editing && toScreen({ x: editing.x1, y: editing.y1 }, view);

  return (
    <main>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Drawing board"
        style={{ cursor: ui.cursor }}
        {...ui.events}
      >
        Drawing board
      </canvas>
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
      <Toolbar tool={tool} onToolChange={ui.chooseTool} />
      {!editing && (ui.selection.length > 0 || (tool !== "hand" && tool !== "selection")) && (
        <StyleBar style={ui.activeStyle} change={ui.changeStyle} count={ui.selection.length} remove={ui.remove} />
      )}
      <BoardControls scale={view.scale} onZoom={delta => ui.zoom(view.scale + delta)} onResetZoom={() => ui.zoom(1)} onUndo={() => ui.step(true)} onRedo={() => ui.step(false)} />
      {error && <div className="alert" role="alert">{error}</div>}
    </main>
  )
}