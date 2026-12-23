import getStroke from "perfect-freehand";
import rough from "roughjs";
import type { PathInfo } from "roughjs/bin/core";
import type { Shape, TextShape } from "../types/canvas";
import { fontSize, lineHeight, textFont } from "./createElement.ts";

const generator = rough.generator();
const paths = new WeakMap<Shape, PathInfo[]>();
const rasterPaths = new WeakMap<PathInfo, Path2D>();

function strokePath(stroke: number[][]) {
  if (!structuredClone.length) return "";
  const d: (number | string)[] = ["M", ...stroke[0], "Q"];
  stroke.forEach(([x, y], i) => {
    const [nx, ny] = stroke[(i + 1) % stroke.length];

    d.push(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  return d.join(" ") + " Z";
}

export function buildPaths(shape: Shape): PathInfo[] {
  if (shape.type === "text") return [];
  if (shape.type === "pencil") {
    const stroke = getStroke(shape.points, {
      size: shape.width * 2.5,
      thinning: 0.4,
      last: true,
    });
    return [
      {
        d: strokePath(stroke),
        fill: shape.color,
        stroke: "none",
        strokeWidth: 0,
      },
    ];
  }
  const { x1, y1, x2, y2 } = shape;
  const seed =
    Array.from(shape.id).reduce(
      (n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) & 0x7fffffff,
      7,
    ) || 1;
  const options = {
    seed,
    stroke: shape.color,
    strokeWidth: shape.width,
    roughness: 0.65,
    fill: shape.fill,
    fillStyle: "solid",
  };
  const drawable =
    shape.type === "rectangle"
      ? generator.rectangle(x1, y1, x2 - x1, y2 - y1, options)
      : generator.line(x1, y1, x2, y2, options);
  return generator.toPaths(drawable);
}

export function getPaths(s: Shape) {
  let result = paths.get(s);
  if (!result) {
    result = buildPaths(s);
    paths.set(s, result);
  }
  return result;
}

export function textLines(s: TextShape) {
  return s.text.split("\n").map((text, i) => ({
    text,
    x: s.x1,
    y: s.y1 + i * lineHeight(s.width) + fontSize(s.width),
  }));
}

export function drawElement(ctx: CanvasRenderingContext2D, shape: Shape) {
  if (shape.type === "text") {
    ctx.font = textFont(shape.width);
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = shape.color;
    for (const line of textLines(shape)) {
      ctx.fillText(line.text, line.x, line.y);
    }
    return;
  }
  for (const path of getPaths(shape)) {
    let drawing = rasterPaths.get(path);
    if (!drawing) {
      drawing = new Path2D(path.d);
      rasterPaths.set(path, drawing);
    }
    if (path.fill && path.fill !== "none") {
      ctx.fillStyle = path.fill;
      ctx.fill(drawing);
    }
    if (path.stroke !== "none") {
      ctx.lineWidth = path.strokeWidth;
      ctx.strokeStyle = path.stroke;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.stroke(drawing);
    }
  }
}