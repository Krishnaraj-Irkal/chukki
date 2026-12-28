import type { Board, Shape, View } from "../types/canvas.ts";
import { origin } from "./geometry.ts";

export const STORAGE_KEY = "chukki.board.v1";
export const emptyBoard = (): Board => ({
  title: "Untitled board",
  shapes: [],
});

const isNumber = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 10_000_000;

const isColor = (s: unknown) =>
  typeof s === "string" && /^#[\da-f]{6}$/i.test(s);
const isId = (id: unknown) =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
const isTitle = (title: unknown) =>
  typeof title === "string" && title.length <= 80 && title.trim().length > 0;
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

function isShape(s: unknown): s is Shape {
  if (
    !isObject(s) ||
    !isId(s.id) ||
    !isColor(s.color) ||
    !isNumber(s.width) ||
    s.width < 1 ||
    s.width > 15
  )
    return false;

  if (s.type === "pencil") {
    return (
      Array.isArray(s.points) &&
      s.points.length > 0 &&
      s.points.length <= 50000 &&
      s.points.every((p) => isObject(p) && isNumber(p.x) && isNumber(p.y))
    );
  }
  if (![s.x1, s.y1, s.x2, s.y2].every(isNumber)) return false;
  if (s.type === "text")
    return typeof s.text === "string" && s.text.length <= 10000;
  return (
    (s.type === "line" || s.type === "rectangle") &&
    (s.fill === undefined || isColor(s.fill))
  );
}

function validShapes(shapes: unknown): shapes is Shape[] {
  return (
    Array.isArray(shapes) &&
    shapes.length <= 10000 &&
    shapes.every(isShape) &&
    new Set(shapes.map((s) => s.id)).size === shapes.length
  );
}

export function isBoard(value: unknown): value is Board {
  return isObject(value) && isTitle(value.title) && validShapes(value.shapes);
}

export function readSaved(raw: string | null): { board: Board; view: View } {
  if (!raw) return { board: emptyBoard(), view: origin };

  const data = JSON.parse(raw);
  if (data?.version !== 1 || !isBoard(data.board))
    throw new Error("Invalid Drawing");
  const v = data.view;
  const view =
    v && [v.x, v.y, v.scale].every(isNumber) && v.scale >= 0.1 && v.scale <= 20
      ? v
      : origin;
  return { board: data.board, view };
}

export const serialize = (board: Board, view: View) =>
  JSON.stringify({ version: 1, board, view });

export type Patch = {
  put: Shape[];
  remove: string[];
  title?: string;
  positions?: number[];
};
export function isPatch(value: unknown): value is Patch {
  return (
    isObject(value) &&
    validShapes(value.put) &&
    Array.isArray(value.remove) &&
    value.remove.length <= 10000 &&
    value.remove.every(isId) &&
    (value.title === undefined || isTitle(value.title)) &&
    (value.positions === undefined ||
      (Array.isArray(value.positions) &&
        value.positions.length === value.put.length &&
        value.positions.every(
          (i) => Number.isInteger(i) && i >= 0 && i <= 10000,
        )))
  );
}

export function applyPatch(board: Board, patch: Patch): Board {
  const shapes = new Map(board.shapes.map((s) => [s.id, s]));
  for (const id of patch.remove) shapes.delete(id);
  const additions: { shape: Shape; index: number }[] = [];
  patch.put.forEach((shape, i) => {
    if (patch.positions && !shapes.has(shape.id))
      additions.push({ shape, index: patch.positions[i] });
    else shapes.set(shape.id, shape);
  });
  const next = Array.from(shapes.values());
  for (const { shape, index } of additions) next.splice(index, 0, shape);
  return { title: patch.title ?? board.title, shapes: next };
}

/** Checks and applies an edit. Every browser must reach the same answer. */
export function applyChecked(board: Board, patch: unknown): Board | undefined {
  if (!isPatch(patch)) return;
  const next = applyPatch(board, patch);
  return next.shapes.length <= 10000 ? next : undefined;
}

export const MAX_BYTES = 4 * 1024 * 1024 - 1024;
export const byteSize = (board: Board) =>
  new TextEncoder().encode(JSON.stringify(board)).length;

export function inverse(board: Board, patch: Patch): Patch {
  const oldIds = new Set(board.shapes.map((s) => s.id));
  const changed = new Set([...patch.remove, ...patch.put.map((s) => s.id)]);
  const positions: number[] = [];
  const put = board.shapes.filter((s, i) => {
    if (!changed.has(s.id)) return false;
    positions.push(i);
    return true;
  });

  return {
    put,
    positions,
    remove: patch.put.filter((s) => !oldIds.has(s.id)).map((s) => s.id),
    title: patch.title === undefined ? undefined : board.title,
  };
}

export function discardConflicts(stack: Patch[], remote: Patch) {
  const touched = new Set([...remote.remove, ...remote.put.map((s) => s.id)]);
  return stack.filter((p) =>
    !(p.title && remote.title) &&
    !p.remove.some((id) => touched.has(id)) &&
    !p.put.some((s) => touched.has(s.id))
  )
}
