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
// import {measureTextShape} from "../src/utils/createElement.ts";

const rect = {
  type: "rectangle",
  id: "a",
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 100,
  color: "#222222",
  width: 2,
}

const dot = {
  type: "pencil", id: "b", points: [{ x: 30, y: 32 }], width: 2, color: "#f75512"
};

const text = { ...rect, type: "text", id: "c", text: "Title" };

const board = { title: "Text & draw", shapes: [rect, dot, text] };

const view = { x: 30, y: -44, scale: 2 };
const both = { grid: true, shape: true };

test("reload restores drawing and viewport", () => {
  assert.deepEqual(readSaved(serialize(board, view)), { board, view });
  assert.equal(readSaved(null).board.shapes.length, 0);
});

test("invalid saved data and invalid edits are rejected", () => {
  assert.throws(() => readSaved("corrupt"));
  assert.throws(() => readSaved(serialize({ ...board, shapes: [rect, rect] }, view)));
  for (const bad of [
    { ...dot, points: [] },
    { ...rect, color: '"><script>' },
    { ...rect, x1: Infinity },
  ]) {
    assert.equal(isPatch({ put: [bad], remove: [] }), false)
  }
})