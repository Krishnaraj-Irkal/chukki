import rough from "roughjs";
import type { Shape, ShapeType } from "../types/canvas";

const generator = rough.generator();

export function createElement(
  id: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  type: ShapeType,
): Shape {
  switch (type) {
    case "line":
    case "rectangle": {
      const roughElement =
        type === "line"
          ? generator.line(x1, y1, x2, y2)
          : generator.rectangle(x1, y1, x2 - x1, y2 - y1);

      return {
        id,
        x1,
        y1,
        x2,
        y2,
        type,
        roughElement,
      };
    }

    case "pencil":
      return {
        id,
        type,
        points: [{ x: x1, y: y1 }],
      };

    case "text":
      return {
        id,
        type,
        x1,
        y1,
        x2,
        y2,
        text: "",
      };

    default:
      throw new Error(`Type of tool not recognised: ${type}`);
  }
}
