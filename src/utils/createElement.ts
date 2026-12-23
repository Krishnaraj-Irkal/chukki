import type { Point, Shape, Style, TextShape } from "../types/canvas";

export const INK = "#242637";
export const DEFAULT_STYLE = { color: INK, width: 2 };
export const fontSize = (width: number) => 16 + 4 * width;
export const lineHeight = (width: number) => fontSize(width) + 6;
export const textFont = (width: number) =>
  fontSize(width) + 'px "Inter Variable", Arial, sans-serif';

export function createElement(
  type: Shape["type"],
  point: Point,
  style: Style,
): Shape {
  const base = { id: crypto.randomUUID(), ...style };
  if (type === "pencil") return { ...base, type, points: [point] };
  const box = { ...base, x1: point.x, y1: point.y, x2: point.x, y2: point.y };
  if (type === "text") return { ...box, type, text: "" };
  return { ...box, type };
}

export function measureTextShape(
  shape: TextShape,
  text: string,
  context: CanvasRenderingContext2D,
): TextShape {
  context.font = textFont(shape.width);
  const lines = text.split("\n");
  const width = lines.reduce(
    (max, line) => Math.max(max, context.measureText(line).width),
    0,
  );
  return {
    ...shape,
    text,
    x2: shape.x1 + width,
    y2: shape.y1 + lineHeight(shape.width) * lines.length,
  };
}
