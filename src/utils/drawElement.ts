import getStroke from "perfect-freehand";
import type { RoughCanvas } from "roughjs/bin/canvas";
import type { Shape } from "../types/canvas";

export const LINE_HEIGHT = 28;

export const getTextFont = (scale = 1) => `${24 * scale}px sans-serif`;

const getSvgPathFromStroke = (stroke: number[][]) => {
  if (!stroke.length) return "";

  const d = stroke.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];

      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);

      return acc;
    },
    ["M", ...stroke[0], "Q"],
  );

  d.push("Z");

  return d.join(" ");
};

export const drawElement = (
  roughCanvas: RoughCanvas,
  context: CanvasRenderingContext2D,
  element: Shape,
) => {
  switch (element.type) {
    case "line":
    case "rectangle": {
      roughCanvas.draw(element.roughElement);
      break;
    }

    case "pencil": {
      const stroke = getSvgPathFromStroke(getStroke(element.points));

      context.fill(new Path2D(stroke));
      break;
    }

    case "text": {
      context.font = getTextFont();
      context.textBaseline = "top";

      const lines = element.text.split("\n");

      lines.forEach((line, index) => {
        const y = element.y1 + index * LINE_HEIGHT;

        context.fillText(line, element.x1, y);
      });

      break;
    }

    default:
      throw new Error("Type of tool not recognised");
  }
};
