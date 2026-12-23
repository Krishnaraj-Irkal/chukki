import type {
  Box,
  GeometricShape,
  Handle,
  Point,
  Shape,
  View,
} from "../types/canvas.ts";

export const origin: View = { x: 0, y: 0, scale: 1 };
export const toWorld = (p: Point, v: View): Point => ({
  x: (p.x - v.x) / v.scale,
  y: (p.y - v.y) / v.scale,
});

export const toScreen = (p: Point, v: View): Point => ({
  x: p.x * v.scale + v.x,
  y: p.y * v.scale + v.y,
});

export function zoomAt(v: View, p: Point, scale: number): View {
  scale = Math.max(0.1, Math.min(20, scale));
  const world = toWorld(p, v);
  return { scale, x: p.x - world.x * scale, y: p.y - world.y * scale };
}

export function ordered({ x1, y1, x2, y2 }: Box): Box {
  return {
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2),
  };
}

export const expand = (b: Box, n: number): Box => ({
  x1: b.x1 - n,
  y1: b.y1 - n,
  x2: b.x2 + n,
  y2: b.y2 + n,
});

export const intersects = (a: Box, b: Box) =>
  a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
export const contains = (b: Box, p: Point) =>
  p.x >= b.x1 && p.x <= b.x2 && p.y >= b.y1 && p.y <= b.y2;

const boxes = new WeakMap<Shape, Box>();
export function bounds(shape: Shape): Box {
  const cached = boxes.get(shape);
  if (cached) return cached;
  let box: Box;
  if (shape.type === "pencil") {
    const first = shape.points[0];
    box = { x1: first.x, y1: first.y, x2: first.x, y2: first.y };
    for (const p of shape.points) {
      box.x1 = Math.min(box.x1, p.x);
      box.y1 = Math.min(box.y1, p.y);
      box.x2 = Math.max(box.x2, p.x);
      box.y2 = Math.max(box.y2, p.y);
    }
  } else box = ordered(shape);
  boxes.set(shape, box);
  return box;
}

export function groupBounds(shapes: Shape[]): Box {
  const box = { ...bounds(shapes[0]) };
  for (const shape of shapes) {
    const b = bounds(shape);
    box.x1 = Math.min(box.x1, b.x1);
    box.y1 = Math.min(box.y1, b.y1);
    box.x2 = Math.max(box.x2, b.x2);
    box.y2 = Math.max(box.y2, b.y2);
  }
  return box;
}

export function fitView(shapes: Shape[], width: number, height: number): View {
  if (!shapes.length) return origin;
  const b = groupBounds(shapes);

  const top = height <= 620 ? 148 : 182;
  const bottom = height <= 620 ? 78 : 100;
  const scale = Math.max(
    0.1,
    Math.min(
      1.5,
      Math.max(100, width - (width < 600 ? 48 : 120)) / (b.x2 - b.x1 || 1),
      Math.max(60, height - top - bottom) / (b.y2 - b.y1 || 1),
    ),
  );
  return {
    scale,
    x: (width - (b.x1 + b.x2) * scale) / 2,
    y: (height + top - bottom - (b.y1 + b.y2) * scale) / 2,
  };
}

export function move(shape: Shape, dx: number, dy: number): Shape {
  if (!dx && !dy) return shape;
  if (shape.type === "pencil")
    return {
      ...shape,
      points: shape.points.map(({ x, y }) => ({ x: x + dx, y: y + dy })),
    };
  return {
    ...shape,
    x1: shape.x1 + dx,
    y1: shape.y1 + dy,
    x2: shape.x2 + dx,
    y2: shape.y2 + dy,
  };
}

export function handles(s: Shape): [Handle, Point][] {
  if (s.type === "pencil" || s.type === "text") return [];
  const { x1, y1, x2, y2 } = s;
  if (s.type === "line")
    return [
      ["start", { x: x1, y: y1 }],
      ["end", { x: x2, y: y2 }],
    ];

  return [
    ["tl", { x: x1, y: y1 }],
    ["tr", { x: x2, y: y1 }],
    ["bl", { x: x1, y: y2 }],
    ["br", { x: x2, y: y2 }],
  ];
}

export function resize(s: GeometricShape, h: Handle, p: Point): GeometricShape {
  const x =
    h === "start" || h === "tl" || h === "bl" ? { x1: p.x } : { x2: p.x };
  const y =
    h === "start" || h === "tl" || h === "tr" ? { y1: p.y } : { y2: p.y };
  const result = { ...s, ...x, ...y };
  return s.type === "rectangle" ? { ...result, ...ordered(result) } : result;
}

export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y);
function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

export function hitTest(p: Point, shapes: Shape[], scale = 1) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    const tolerance = 6 / scale + s.width;
    if (!contains(expand(bounds(s), tolerance), p)) continue;
    const handle = handles(s).find(
      ([, pt]) => distance(pt, p) <= tolerance,
    )?.[0];
    if (handle) return { shape: s, handle };
    if (
      s.type === "line" &&
      segmentDistance(p, { x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }) > tolerance
    )
      continue;
    if (
      s.type === "pencil" &&
      !s.points.some(
        (pt, j, points) =>
          segmentDistance(p, points[j - 1] ?? pt, pt) <= tolerance,
      )
    )
      continue;
    return { shape: s, handle: undefined };
  }
}

export function marquee(shapes: Shape[], box: Box) {
  const area = ordered(box);
  return shapes
    .filter((s) => {
      const b = bounds(s);
      return (
        b.x1 >= area.x1 && b.x2 <= area.x2 && b.y1 >= area.y1 && b.y2 <= area.y2
      );
    })
    .map((s) => s.id);
}
