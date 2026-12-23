import { test } from "node:test";
import assert from "node:assert/strict";
import { getElementAtPosition, adjustElementCoordinates } from "../src/legacy/utils/geometry.ts";

const box = { id: 0, type: "rectangle", x1: 0, y1: 0, x2: 90, y2: 80 };

test("overlapping shapes pick the last drawn shape", () => {
  const top = { ...box, id: 1 };
  assert.equal(getElementAtPosition(45, 40, [box, top]).id, 1);
});

test("a single pencil post is selectable", () => {
  const dot = { id: 1, type: "pencil", points: [{ x: 40, y: 45 }] };
  assert.equal(getElementAtPosition(42, 45, [dot]).id, 1);
  assert.equal(getElementAtPosition(85, 85, [dot]), undefined);
});

test("drawing backwards gives an ordered box", () => {
  assert.deepEqual(adjustElementCoordinates({ ...box, x1: 110, y1: 120 }),
    { x1: 90, y1: 80, x2: 110, y2: 120 });
})

test("a long line cannot capture a click far away", () => {
  const line = { ...box, type: "line", x2: 10000, y2: 0 };
  assert.equal(getElementAtPosition(5000, 30, [line]), undefined)
  assert.equal(getElementAtPosition(5000, 3, [line]).position, "inside")
})
