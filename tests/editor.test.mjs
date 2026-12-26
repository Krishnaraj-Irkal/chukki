import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyPatch,
  discardConflicts,
  inverse,
  isPatch,
  readSaved,
  serialize,
} from "../src/utils/board.ts";
import {
  bounds,
  fitView,
  hitTest,
  marquee,
  move,
  resize,
  toScreen,
  toWorld,
  zoomAt,
} from "../src/utils/geometry.ts";
import { buildPaths, getPaths, textLines } from "../src/utils/drawElement.ts";
import { measureTextShape } from "../src/utils/createElement.ts";
import { snapBox, snapPoint } from "../src/utils/snapping.ts";
import { previewGesture } from "../src/utils/gestures.ts"
import { exportBounds, toSvg } from "../src/utils/exportBoard.ts";

const rect = {
  type: "rectangle",
  id: "a",
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 100,
  color: "#222222",
  width: 2,
};

const dot = {
  type: "pencil",
  id: "b",
  points: [{ x: 30, y: 32 }],
  width: 2,
  color: "#f75512",
};

const text = { ...rect, type: "text", id: "c", text: "Title" };

test("click selects the topmost overlapping shape", () => {
  assert.equal(hitTest({ x: 30, y: 32 }, board.shapes).shape.id, "c");
  assert.equal(hitTest({ x: 30, y: 32 }, [rect, dot]).shape.id, "b");
});

test("long lines only capture clicks near the segment", () => {
  const line = { ...rect, type: "line", x2: 10000, y2: 0 };
  assert.equal(hitTest({ x: 5000, y: 40 }, [line]), undefined);
  assert.equal(hitTest({ x: 5000, y: 2 }, [line]).shape, line);
  assert.equal(hitTest({ x: 0, y: 0 }, [line]).handle, "start");
});

test("single pencil dots have a hit area and a drawable path", () => {
  assert.equal(hitTest({ x: 32, y: 32 }, [dot]).shape, dot);
  assert.equal(hitTest({ x: 46, y: 48 }, [dot]), undefined);
  assert.match(getPaths(dot)[0].d, /^M/)
});

test("dragging a corner past its opposite keeps ordered rectangle bounds", () => {
  const next = resize(rect, "tl", { x: 170, y: 150 });
  assert.deepEqual(bounds(next), { x1: 100, y1: 100, x2: 170, y2: 150 });
  assert.equal(rect.x1, 0);
});

test("reversed marquee includes only fully enclosed shapes", () => {
  assert.deepEqual(marquee(board.shapes, { x1: 90, y1: 900, x2: 10, y2: 20 }), [
    "b",
  ]);
});

test("fit avoids drawing over the floating toolbar", () => {
  const large = { ...rect, y1: -130, x2: 640, y2: 240 };
  const v = fitView([large], 1280, 720);
  assert.ok(toScreen({ x: 0, y: large.y1 }, v).y > 160);
  assert.ok(toScreen({ x: 640, y: large.y2 }, v).y < 640);
});

test("grid snaps negative coordinates and shape anchors take priority", () => {
  const result = snapPoint({ x: -12, y: 49 }, [rect], both, 1);
  assert.deepEqual(result.point, { x: -20, y: 50 });
  assert.equal(result.guides.y, 50);
});

test("snap tolerance stays constant in screen pixels", () => {
  const box = { x1: 104, y1: 300, x2: 127, y2: 350 };
  const settings = { grid: false, shapes: true };
  assert.equal(snapBox(box, [rect], settings, 1).dx, -4);
  assert.equal(snapBox(box, [rect], settings, 2).dx, 0);
});

test("moving a group ignores itself and keeps its relative spacing", () => {
  const drag = { kind: "move", original: [rect, dot], start: { x: 0, y: 0 }, pointer: 1 };
  const settings = { shapes: true, grid: false };
  const { put } = previewGesture(drag, { x: 3, y: 3 }, [rect, dot], settings, 1);
  assert.equal(put[0].x1, 3);
  assert.deepEqual(put[1].points, [{ x: 33, y: 35 }]);
  assert.deepEqual(previewGesture(drag, drag.start, [rect, dot], settings, 1).put, [])
})

test("one inverse restores the group, title, and original stackign order", () => {
  const change = {
    put: [move(dot, 30, 5)],
    remove: ["a", "c"],
    title: "New title",
  };
  const next = applyPatch(board, change);
  const undo = inverse(board, change);
  assert.deepEqual(applyPatch(next, undo), board);
  const redo = inverse(next, undo);
  assert.deepEqual(applyPatch(board, redo), next);
});

test("undo of a local edit preserves unrelated remote changes", () => {
  const local = { put: [move(rect, 8, 10)], remove: [] };
  const remote = { put: [], remove: ["b"] };
  const undo = inverse(board, local);
  const after = applyPatch(applyPatch(board, local), remote);
  assert.deepEqual(discardConflicts([undo], remote), [undo]);
  assert.deepEqual(applyPatch(after, undo).shapes, [rect, text]);
  assert.deepEqual(discardConflicts([undo], { put: [rect], remove: [] }), []);
});

const board = { title: "Text & draw", shapes: [rect, dot, text] };

const view = { x: 30, y: -44, scale: 2 };
const both = { grid: true, shapes: true };

test("reload restores drawing and viewport", () => {
  assert.deepEqual(readSaved(serialize(board, view)), { board, view });
  assert.equal(readSaved(null).board.shapes.length, 0);
});

test("invalid saved data and invalid edits are rejected", () => {
  assert.throws(() => readSaved("corrupt"));
  assert.throws(() =>
    readSaved(serialize({ ...board, shapes: [rect, rect] }, view)),
  );
  for (const bad of [
    { ...dot, points: [] },
    { ...rect, color: '"><script>' },
    { ...rect, x1: Infinity },
  ]) {
    assert.equal(isPatch({ put: [bad], remove: [] }), false);
  }
});

test("cached pathsequal fresh ones and edits get a new result", () => {
  for (const shape of [rect, dot]) {
    assert.deepEqual(buildPaths(shape), getPaths(shape));
    assert.equal(getPaths(shape), getPaths(shape));
    assert.notDeepEqual(getPaths(move(shape, 10, 10)), getPaths(shape));
    assert.deepEqual(
      getPaths(JSON.parse(JSON.stringify(shape))),
      getPaths(shape),
    );
  }
});

test("multiline measurements use the widest line and include empty lines", () => {
  const s = measureTextShape(text, "One\n\nThree", {
    measureText: (line) => ({ width: line.length * 10 }),
  });
  assert.equal(s.x2, 50);
  assert.equal(s.y2, 90);
  assert.deepEqual(
    textLines(s).map((l) => l.y),
    [24, 54, 84],
  );
});


test("SVG escapes user text and exports each line separately", () => {
  const xml = toSvg({ ...board, shapes: [rect, { ...text, text: "A & B\n<script>" }] });
  assert.match(xml, /Text &amp; draw/);
  assert.match(xml, /A &amp; B/);
  assert.match(xml, /&lt;script&gt;/);
  assert.equal(xml.match(/<text /g).length, 2);
  assert.match(xml, /<path /);
});

test("export includes negative and offscreen shapes with padding", () => {
  assert.deepEqual(exportBounds([rect, move(dot, -1030, 0)]), {
    x: -1032,
    y: -32,
    width: 1164,
    height: 164,
  });
  assert.throws(() => exportBounds([]));
});

test("every stroke width in the style bar is a valid shape", () => {
  for (const width of [1, 2, 4, 7, 10, 15])
    assert.equal(isPatch({ put: [{ ...rect, width }], remove: [] }), true);
});
