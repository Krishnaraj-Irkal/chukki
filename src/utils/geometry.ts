import type { Position, Shape, Point, LineOrRectangle } from "../types/canvas";

const nearPoint = (
  x: number,
  y: number,
  x1: number,
  y1: number,
  name: Position,
) => {
  return Math.abs(x - x1) < 5 && Math.abs(y - y1) < 5 ? name : null;
};

const onLine = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number,
  y: number,
  maxDistance = 5,
) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.min(
    1,
    Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy) <= maxDistance
    ? "inside"
    : null;
};

const positionWithinElement = (x: number, y: number, element: Shape) => {
  switch (element.type) {
    case "line": {
      const { x1, y1, x2, y2 } = element;
      const on = onLine(x1, y1, x2, y2, x, y);
      const start = nearPoint(x, y, x1, y1, "start");
      const end = nearPoint(x, y, x2, y2, "end");
      return start || end || on;
    }
    case "rectangle": {
      const { x1, y1, x2, y2 } = element;
      const topLeft = nearPoint(x, y, x1, y1, "tl");
      const topRight = nearPoint(x, y, x2, y1, "tr");
      const bottomLeft = nearPoint(x, y, x1, y2, "bl");
      const bottomRight = nearPoint(x, y, x2, y2, "br");
      const inside = x >= x1 && x <= x2 && y >= y1 && y <= y2 ? "inside" : null;
      return topLeft || topRight || bottomLeft || bottomRight || inside;
    }
    case "pencil": {
      if (element.points.length === 1) {
        const dot = element.points[0];
        const dotRadius = 9;

        return distance(dot, { x, y }) <= dotRadius ? "inside" : null;
      }
      const betweenAnyPoint = element.points.some((point, index) => {
        const nextPoint = element.points[index + 1];
        if (!nextPoint) return false;
        return (
          onLine(point.x, point.y, nextPoint.x, nextPoint.y, x, y, 5) != null
        );
      });
      return betweenAnyPoint ? "inside" : null;
    }
    case "text": {
      const { x1, y1, x2, y2 } = element;
      return x >= x1 && x <= x2 && y >= y1 && y <= y2 ? "inside" : null;
    }
    default:
      throw new Error("Type of tool not recognised");
  }
};

const distance = (a: Point, b: Point) =>
  Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));

const getElementAtPosition = (x: number, y: number, elements: Shape[]) => {
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i];
    const position = positionWithinElement(x, y, element);
    if (position) return { ...element, position };
  }
};

const adjustElementCoordinates = (element: LineOrRectangle) => {
  const { type, x1, y1, x2, y2 } = element;
  if (type === "rectangle") {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    return { x1: minX, y1: minY, x2: maxX, y2: maxY };
  } else {
    if (x1 < x2 || (x1 === x2 && y1 < y2)) {
      return { x1, y1, x2, y2 };
    } else {
      return { x1: x2, y1: y2, x2: x1, y2: y1 };
    }
  }
};

const cursorForPosition = (position: Position | null) => {
  switch (position) {
    case "tl":
    case "br":
    case "start":
    case "end":
      return "nwse-resize";
    case "tr":
    case "bl":
      return "nesw-resize";
    default:
      return "move";
  }
};

const resizedCoordinates = (
  clientX: number,
  clientY: number,
  position: Position | null,
  coordinates: { x1: number; y1: number; x2: number; y2: number },
) => {
  const { x1, y1, x2, y2 } = coordinates;
  switch (position) {
    case "tl":
    case "start":
      return { x1: clientX, y1: clientY, x2, y2 };
    case "tr":
      return { x1, y1: clientY, x2: clientX, y2 };
    case "end":
    case "br":
      return { x1, y1, x2: clientX, y2: clientY };
    case "bl":
      return { x1: clientX, y1, x2, y2: clientY };
    default:
      return null; //should not really happen
  }
};

export {
  getElementAtPosition,
  adjustElementCoordinates,
  cursorForPosition,
  resizedCoordinates,
};
