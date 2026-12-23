export type Tool = "selection" | "hand" | Shape["type"];
export type Point = { x: number; y: number };
export type Box = { x1: number; y1: number; x2: number; y2: number };
export type Style = { color: string; width: number };
type Base = Style & { id: string };
export type GeometricShape = Base &
  Box & { type: "line" | "rectangle"; fill?: string };
export type TextShape = Base & Box & { type: "text"; text: string };
export type PencilShape = Base & { type: "pencil"; points: Point[] };
export type Shape = GeometricShape | TextShape | PencilShape;
export type Board = { title: string; shapes: Shape[] };
export type View = Point & { scale: number };
export type Handle = "tl" | "tr" | "bl" | "br" | "start" | "end";
export type Snap = { grid: boolean; shapes: boolean };
export type Guides = { x?: number; y?: number };
