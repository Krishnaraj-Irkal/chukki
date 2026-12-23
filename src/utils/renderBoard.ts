import type { Box, Guides, Shape, View } from "../types/canvas";
import { drawElement } from "./drawElement";
import {
  bounds,
  expand,
  groupBounds,
  handles,
  intersects,
  ordered,
} from "./geometry";
import { GRID } from "./snapping";

export type Preview = { put: Shape[]; guides?: Guides; area?: Box };
export const noPreview: Preview = { put: [] };
const accent = "#6851e7";

export function renderBoard(
  canvas: HTMLCanvasElement,
  view: View,
  shapes: Shape[],
  selected: Set<string>,
  preview: Preview,
  editing?: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const { x, y, scale } = view;
  const unit = 1 / scale;
  const screen = expand(
    { x1: -x * unit, y1: -y * unit, x2: (w - x) * unit, y2: (h - y) * unit },
    24 * unit + 18,
  );
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let step = GRID * scale;
  while (step < 12) step *= 2;
  ctx.fillStyle = "#dcdce6";
  ctx.beginPath();
  for (let i = x % step; i < w; i += step) {
    for (let j = y % step; j < h; j += step) {
      ctx.moveTo(i + 1, j);
      ctx.arc(i, j, 1, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const overrides = new Map(preview.put.map((s) => [s.id, s]));
  const active: Shape[] = [];
  function paint(s: Shape) {
    if (s.id === editing) return;
    if (selected.has(s.id)) active.push(s);
    if (intersects(bounds(s), screen)) drawElement(ctx!, s);
  }
  for (const s of shapes) {
    paint(overrides.get(s.id) ?? s);
    overrides.delete(s.id);
  }
  for (const s of overrides.values()) paint(s);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4 * unit;
  const outline = (b: Box) =>
    ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
  if (active.length) {
    ctx.setLineDash([5 * unit, 4 * unit]);
    for (const s of active) {
      outline(expand(bounds(s), 5 * unit));
    }
    ctx.setLineDash([]);
    if (active.length > 1) outline(expand(groupBounds(active), 9 * unit));
    else {
      ctx.fillStyle = "white";
      for (const [, p] of handles(active[0])) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  if (preview.area) {
    const b = ordered(preview.area);
    ctx.fillStyle = "#7550fe14";
    ctx.fillRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
    outline(b);
  }
  const guides = preview.guides;
  if (guides) {
    ctx.strokeStyle = "#eb589b";
    ctx.lineWidth = unit;
    ctx.setLineDash([5 * unit, 4 * unit]);
    ctx.beginPath();
    if (guides.x !== undefined) {
      ctx.moveTo(guides.x, screen.y1);
      ctx.lineTo(guides.x, screen.y2);
    }
    if (guides.y !== undefined) {
      ctx.moveTo(screen.x1, guides.y);
      ctx.lineTo(screen.x2, guides.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
