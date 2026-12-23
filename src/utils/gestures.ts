import type {
  GeometricShape,
  Handle,
  Point,
  Shape,
  Snap,
  View,
} from "../types/canvas";
import { distance, groupBounds, move, resize } from "./geometry.ts";
import type { Preview } from "./renderBoard";
import { snapBox, snapPoint } from "./snapping.ts";

type Drag =
  | { kind: "pan"; original: View }
  | { kind: "select"; extend: string[] }
  | { kind: "move"; original: Shape[] }
  | { kind: "resize"; shape: GeometricShape; handle: Handle }
  | { kind: "draw"; shape: Shape };
export type Gesture = Drag & { pointer: number; start: Point };

export function previewGesture(
  drag: Gesture,
  p: Point,
  shapes: Shape[],
  snap: Snap,
  scale: number,
): Preview {
  const { start } = drag;
  if (drag.kind === "pan") return { put: [] };
  if (drag.kind === "select") {
    return { put: [], area: { x1: start.x, y1: start.y, x2: p.x, y2: p.y } };
  }
  if (drag.kind === "draw" && drag.shape.type === "pencil") {
    const { points } = drag.shape;
    if (
      points.length < 50000 &&
      distance(points[points.length - 1], p) * scale >= 0.8
    )
      points.push(p);
    return { put: [{ ...drag.shape }] };
  }
  if (distance(start, p) * scale < 2) return { put: [] };
  if (drag.kind === "move") {
    const ids = new Set(drag.original.map((s) => s.id));
    const others = shapes.filter((s) => !ids.has(s.id));
    const x = p.x - start.x,
      y = p.y - start.y;
    const b = groupBounds(drag.original);
    const { dx, dy, guides } = snapBox(
      { x1: b.x1 + x, y1: b.y1 + y, x2: b.x2 + x, y2: b.y2 + y },
      others,
      snap,
      scale,
    );
    return {
      put: drag.original
        .map((s) => move(s, x + dx, y + dy))
        .filter((s, i) => s !== drag.original[i]),
      guides,
    };
  }
  const s = drag.shape;
  if (s.type !== "line" && s.type !== "rectangle") return { put: [] };
  const { point, guides } = snapPoint(
    p,
    shapes.filter((o) => o.id !== s.id),
    snap,
    scale,
  );
  const next = resize(s, drag.kind === "resize" ? drag.handle : "end", point);
  if (next.x1 === next.x2 && next.y1 === next.y2) return { put: [] };
  return { put: [next], guides };
}
