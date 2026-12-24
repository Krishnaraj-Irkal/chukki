import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent, RefObject } from "react";
import { usePressedKeys, hasCtrlOrCmd } from "./usePressedKey";
import type { useHistory } from "./useHistory";
import type {
  Point,
  Shape,
  Snap,
  Style,
  TextShape,
  Tool,
} from "../types/canvas";
import {
  createElement,
  DEFAULT_STYLE,
  measureTextShape,
} from "../utils/createElement";
import {
  distance,
  fitView,
  hitTest,
  marquee,
  toWorld,
  zoomAt,
} from "../utils/geometry";
import { type Gesture, previewGesture } from "../utils/gestures";
import { noPreview, renderBoard } from "../utils/renderBoard";
import { snapPoint } from "../utils/snapping";

const off = { grid: false, shapes: false };
const keys: Record<string, Tool> = {
  v: "selection",
  h: "hand",
  l: "line",
  r: "rectangle",
  p: "pencil",
  t: "text",
};
type CanvasEvent = PointerEvent<HTMLCanvasElement>;
const pos = (event: CanvasEvent): Point => ({
  x: event.clientX,
  y: event.clientY,
});

export function useCanvas(
  history: ReturnType<typeof useHistory>,
  locked: boolean,
  canvas: RefObject<HTMLCanvasElement | null>,
) {
  const { board, view, setView, commit, undo, redo } = history;
  const shapes = board.shapes;
  const [tool, setTool] = useState<Tool>("selection");
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [snap, setSnap] = useState<Snap>({ grid: false, shapes: true });
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<TextShape | null>(null);
  const [preview, setPreview] = useState(noPreview);
  const [hover, setHover] = useState("");
  const [panning, setPanning] = useState(false);

  const gesture = useRef<Gesture | null>(null);
  const space = usePressedKeys("Space");
  const ids = useMemo(() => new Set(selected), [selected]);
  const selection = useMemo(
    () => (ids.size ? shapes.filter((s) => ids.has(s.id)) : []),
    [shapes, ids],
  );
  const activeStyle = selection.length
    ? { color: selection[0].color, width: selection[0].width }
    : style;

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    function draw() {
      if (node) renderBoard(node, view, shapes, ids, preview, editing?.id);
    }

    const frame = requestAnimationFrame(draw);
    window.addEventListener("resize", draw);
    document.fonts.addEventListener("loadingdone", draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", draw);
      document.fonts.removeEventListener("loadingdone", draw);
    };
  }, [view, shapes, ids, preview, editing, canvas]);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (gesture.current || editing) return;
      if (hasCtrlOrCmd(e)) {
        setView((v) =>
          zoomAt(
            v,
            { x: e.clientX, y: e.clientY },
            v.scale * Math.exp(-e.deltaY * 0.002),
          ),
        );
      } else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [editing, setView, canvas]);

  function cancel() {
    gesture.current = null;
    setPreview(noPreview);
    setPanning(false);
  }

  function chooseTool(next: Tool) {
    cancel();
    setSelected([]);
    setTool(next);
    setHover("");
  }

  function onPointerDown(event: CanvasEvent) {
    if (editing || gesture.current || event.button > 1 || !event.isPrimary)
      return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = toWorld(pos(event), view);
    const base = { start: p, pointer: event.pointerId };
    if (tool === "hand" || space.current || event.button === 1) {
      setPanning(true);
      gesture.current = {
        ...base,
        kind: "pan",
        start: pos(event),
        original: view,
      };
      return;
    }
    if (locked) return;
    const settings = event.altKey ? off : snap;
    if (tool !== "selection") {
      const start =
        tool === "pencil"
          ? p
          : snapPoint(p, shapes, settings, view.scale).point;
      const shape = createElement(tool, start, style);
      if (shape.type === "text") {
        setEditing(shape);
        return;
      }
      gesture.current = { ...base, kind: "draw", shape };
      if (shape.type === "pencil") setPreview({ put: [shape] });
      return;
    }
    const hit = hitTest(p, shapes, view.scale);
    if (!hit) {
      gesture.current = {
        ...base,
        kind: "select",
        extend: event.shiftKey ? selected : [],
      };
      if (!event.shiftKey) setSelected([]);
      return;
    }
    const { shape, handle } = hit;
    if (event.shiftKey) {
      setSelected(
        ids.has(shape.id)
          ? selected.filter((id) => id !== shape.id)
          : [...selected, shape.id],
      );
      return;
    }
    const group = ids.has(shape.id) ? selection : [shape];
    setSelected(group.map((s) => s.id));
    if (
      handle &&
      group.length === 1 &&
      (shape.type === "line" || shape.type === "rectangle")
    ) {
      gesture.current = { ...base, kind: "resize", shape, handle };
    } else gesture.current = { ...base, kind: "move", original: group };
  }

  function onPointerMove(event: CanvasEvent) {
    const drag = gesture.current;
    const p = toWorld(pos(event), view);
    if (!drag) {
      if (tool === "selection") {
        const hit = hitTest(p, shapes, view.scale);
        setHover(
          space.current
            ? "grab"
            : hit?.handle
              ? "crosshair"
              : hit
                ? "move"
                : "",
        );
      }
      return;
    }
    if (drag.pointer !== event.pointerId) return;
    if (drag.kind === "pan") {
      const { x, y, scale } = drag.original;
      setView({
        scale,
        x: x + event.clientX - drag.start.x,
        y: y + event.clientY - drag.start.y,
      });
    } else {
      setPreview(
        previewGesture(drag, p, shapes, event.altKey ? off : snap, view.scale),
      );
    }
  }

  function onPointerUp(event: CanvasEvent) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    cancel();
    if (locked || drag.kind === "pan") return;
    const p = toWorld(pos(event), view);
    const next = previewGesture(
      drag,
      p,
      shapes,
      event.altKey ? off : snap,
      view.scale,
    );
    if (drag.kind === "select" && next.area) {
      setSelected([
        ...new Set([...drag.extend, ...marquee(shapes, next.area)]),
      ]);
      return;
    }
    const put =
      drag.kind === "draw" ? next.put : existingOnly(next.put, shapes);
    if (put.length) commit({ put, remove: [] });
    else if (
      drag.kind === "move" &&
      drag.original.length === 1 &&
      distance(drag.start, p) * view.scale < 2
    ) {
      const s = drag.original[0];
      if (s.type === "text") setEditing(s);
    }
  }

  function saveText(text: string) {
    const ctx = canvas.current?.getContext("2d");
    setEditing(null);
    if (!ctx || !editing || editing.text === text || locked) return;
    const exists = shapes.some((s) => s.id === editing.id);
    if (editing.text && !exists) return;
    if (text.trim())
      commit({ put: [measureTextShape(editing, text, ctx)], remove: [] });
    else if (exists) commit({ put: [], remove: [editing.id] });
  }

  function changeStyle(change: Partial<Style>) {
    setStyle({ ...activeStyle, ...change });
    const ctx = canvas.current?.getContext("2d");
    if (!selection.length || locked || !ctx) return;
    const put = selection.map((s) => {
      const styled = { ...s, ...change };
      return styled.type === "text"
        ? measureTextShape(styled, styled.text, ctx)
        : styled;
    });
    commit({ put, remove: [] });
  }

  function remove() {
    if (!selection.length || locked) return;
    commit({ put: [], remove: selection.map((s) => s.id) });
    setSelected([]);
  }

  function step(back: boolean) {
    if (locked || gesture.current || editing) return;
    setSelected([]);
    if (back) undo();
    else redo();
  }

  function zoom(scale: number) {
    setView((v) => zoomAt(v, { x: innerWidth / 2, y: innerHeight / 2 }, scale));
  }

  function fit(list: Shape[] = shapes) {
    setView(fitView(list, innerWidth, innerHeight));
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        editing ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLInputElement ||
        document.querySelector("dialog[open]")
      )
        return;

      if (event.key === "Escape") {
        chooseTool("selection");
        return;
      }
      if (gesture.current || locked || event.altKey) return;
      const key = event.key.toLowerCase();
      if (hasCtrlOrCmd(event)) {
        if (key === "z" || key === "y") {
          event.preventDefault();
          step(key === "z" && !event.shiftKey);
        } else if (key === "a") {
          event.preventDefault();
          chooseTool("selection");
          setSelected(shapes.map((s) => s.id));
        }
      } else if (key === "backspace" || key === "delete") {
        event.preventDefault();
        remove();
      } else if (keys[key]) chooseTool(keys[key]);
      else if (key === "f") fit();
    }
    document.addEventListener("keydown", keydown);
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", cancel);
    };
  });

  return {
    tool,
    chooseTool,
    snap,
    setSnap,
    activeStyle,
    changeStyle,
    selection,
    remove,
    editing,
    saveText,
    cancelText: () => setEditing(null),
    zoom,
    fit,
    step,
    cursor: panning
      ? "grabbing"
      : tool === "hand"
        ? "grab"
        : tool === "selection"
          ? hover || "default"
          : tool === "text"
            ? "text"
            : "crosshair",
    events: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    },
  };
}

function existingOnly(changes: Shape[], shapes: Shape[]) {
  if (!changes.length) return changes;
  const ids = new Set(shapes.map((s) => s.id));
  return changes.filter((s) => ids.has(s.id));
}
