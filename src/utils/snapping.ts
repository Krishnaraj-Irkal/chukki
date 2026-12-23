import type { Box, Guides, Point, Shape, Snap } from "../types/canvas";
import { bounds } from "./geometry.ts";
export const GRID = 20;
const anchors = (start: number, end: number) =>
  start === end ? [start] : [start, (start + end) / 2, end];

function nearest(
  values: number[],
  targets: number[],
  tolerance: number,
  grid: boolean,
) {
  let delta = 0,
    guide: number | undefined;
  for (const v of values) {
    for (const target of targets) {
      const diff = target - v;
      if (Math.abs(diff) < tolerance) {
        tolerance = Math.abs(diff);
        delta = diff;
        guide = target;
      }
    }
  }
  if (guide === undefined && grid) {
    delta = Math.round(values[0] / GRID) * GRID - values[0];
  }
  return { delta, guide };
}

export function snapBox(
  box: Box,
  others: Shape[],
  settings: Snap,
  scale: number,
) {
  const xs: number[] = [],
    ys: number[] = [];
  if (settings.shapes) {
    for (const shape of others) {
      const b = bounds(shape);
      xs.push(...anchors(b.x1, b.x2));
      ys.push(...anchors(b.y1, b.y2));
    }
  }
  const x = nearest(anchors(box.x1, box.x2), xs, 6 / scale, settings.grid);
  const y = nearest(anchors(box.y1, box.y2), ys, 6 / scale, settings.grid);
  const guides: Guides = { x: x.guide, y: y.guide };
  return { dx: x.delta, dy: y.delta, guides };
}

export function snapPoint(
  p: Point,
  others: Shape[],
  settings: Snap,
  scale: number,
) {
  const { dx, dy, guides } = snapBox(
    { x1: p.x, x2: p.x, y1: p.y, y2: p.y },
    others,
    settings,
    scale,
  );
  return { point: { x: p.x + dx, y: p.y + dy }, guides };
}
