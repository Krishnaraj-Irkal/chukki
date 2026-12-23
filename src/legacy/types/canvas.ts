import type { Drawable } from "roughjs/bin/core";

type Tool = "selection" | "line" | "rectangle" | "pencil" | "text";
type ShapeType = "line" | "rectangle" | "pencil" | "text";
type Position = "tl" | "tr" | "bl" | "br" | "start" | "end" | "inside";
type Action = "none" | "drawing" | "moving" | "resizing" | "writing" | "panning";
type Point = { x: number; y: number };
type LineOrRectangle = {
  id: number;
  type: "line" | "rectangle";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  roughElement: Drawable;
};
type PencilShape = {
  id: number;
  type: "pencil";
  points: Point[];
};
type TextShape = {
  id: number;
  type: "text";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  text: string;
};
type Shape = LineOrRectangle | PencilShape | TextShape;
type SelectedShape = Shape & {
  position: Position | null;
  offsetX: number;
  offsetY: number;
};

export type {
  Tool,
  ShapeType,
  Position,
  Action,
  Point,
  LineOrRectangle,
  Shape,
  SelectedShape,
}