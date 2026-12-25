import type { Board, Shape } from "../types/canvas";
import { expand, groupBounds } from "./geometry.ts";
import { fontSize } from "./createElement.ts";
import { drawElement, getPaths, textLines } from "./drawElement.ts";

export function exportBounds(shapes: Shape[]) {
  if (!shapes.length) throw new Error("Draw something before exporting.");
  const { x1, y1, x2, y2 } = expand(groupBounds(shapes), 32);
  return {
    x: x1,
    y: y1,
    width: Math.ceil(x2 - x1),
    height: Math.ceil(y2 - y1),
  };
}

const escapeXml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

export function toSvg(board: Board) {
  const { x, y, width, height } = exportBounds(board.shapes);
  const elements = board.shapes.flatMap((s) => {
    if (s.type === "text") {
      return textLines(s).map(
        (line) =>
          `<text x="${line.x}" y="${line.y}" font-family="Inter, Arial, sans-serif" font-size="${fontSize(s.width)}" fill="${s.color}" xml:space="preserve">${escapeXml(line.text)}</text>`,
      );
    }
    return getPaths(s).map(
      (p) =>
        `<path d="${p.d}" fill="${p.fill ?? "none"}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"/>`,
    );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}" stroke-linecap="round" stroke-linejoin="round">
    <title>${escapeXml(board.title)}</title>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="white"/>
    ${elements.join("\n")}
    </svg>`;
}

export async function toPng(board: Board) {
  const { x, y, width, height } = exportBounds(board.shapes);
  const scale = Math.min(
    2,
    8192 / width,
    8192 / height,
    Math.sqrt(16000000 / (width * height)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("PNG unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  for (const s of board.shapes) drawElement(ctx, s);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG too large"))),
      "image/png",
    ),
  );
}

export async function download(board: Board, format: "png" | "svg") {
  const blob =
    format === "png"
      ? await toPng(board)
      : new Blob([toSvg(board)], {type:"image/svg+xml;charset=utf-8"});
  
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href=url;
  link.download=board.title.replace(/[^\p{L}\p{N} _-]/gu, "_") + "." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}
