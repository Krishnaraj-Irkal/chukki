import { useLayoutEffect, useState, type MouseEvent } from "react";
import rough from "roughjs";

const generator = rough.generator();

type ShapeType = "line" | "rectangle";
type Handle = "tl" | "tr" | "bl" | "br" | "start" | "end";
type Position = Handle | "inside";
type Point = { x: number; y: number };
type Coordinates = { x1: number; y1: number; x2: number; y2: number };

function createElement(
  id: number, x1: number, y1: number, x2: number, y2: number, type: ShapeType,
) {
  const roughElement =
    type === "line"
      ? generator.line(x1, y1, x2, y2)
      : generator.rectangle(x1, y1, x2 - x1, y2 - y1);

  return { id, x1, y1, x2, y2, type, roughElement };
}

type Shape = ReturnType<typeof createElement>;
type SelectedShape = Shape & { position: Position; offsetX: number; offsetY: number };

const nearPoint = (x: number, y: number, x1: number, y1: number, name: Handle) => {
  return Math.abs(x - x1) < 5 && Math.abs(y - y1) < 5 ? name : null;
};

const positionWithinElement = (x: number, y: number, element: Shape): Position | null => {
  const { type, x1, x2, y1, y2 } = element;
  if (type === "rectangle") {
    const topLeft = nearPoint(x, y, x1, y1, "tl");
    const topRight = nearPoint(x, y, x2, y1, "tr");
    const bottomLeft = nearPoint(x, y, x1, y2, "bl");
    const bottomRight = nearPoint(x, y, x2, y2, "br");
    const inside = x >= x1 && x <= x2 && y >= y1 && y <= y2 ? "inside" : null;
    return topLeft || topRight || bottomLeft || bottomRight || inside;
  } else {
    const a = { x: x1, y: y1 };
    const b = { x: x2, y: y2 };
    const c = { x, y };
    const offset = distance(a, b) - (distance(a, c) + distance(b, c));
    const start = nearPoint(x, y, x1, y1, "start");
    const end = nearPoint(x, y, x2, y2, "end");
    const inside = Math.abs(offset) < 1 ? "inside" : null;
    return start || end || inside;
  }
};

const distance = (a: Point, b: Point) =>
  Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));

const getElementAtPosition = (x: number, y: number, elements: Shape[]) => {
  for (const element of elements) {
    const position = positionWithinElement(x, y, element);
    if (position) return { ...element, position };
  }
};

const adjustElementCoordinates = (element: Shape) => {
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

const cursorForPosition = (position: Position) => {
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

const resizedCoordinates = (clientX: number, clientY: number, position: Handle, coordinates: Coordinates) => {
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
  }
};

const App = () => {
  const [elements, setElements] = useState<Shape[]>([]);
  const [action, setAction] = useState<"none" | "drawing" | "moving" | "resizing">("none");
  const [tool, setTool] = useState<"selection" | ShapeType>("line");
  const [selectedElement, setSelectedElement] = useState<SelectedShape | null>(null);

  useLayoutEffect(() => {
    const canvas = document.getElementById("canvas") as HTMLCanvasElement;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);

    const roughCanvas = rough.canvas(canvas);
    elements.forEach(({ roughElement }) => roughCanvas.draw(roughElement));
  }, [elements]);

  const updateElement = (id: number, x1: number, y1: number, x2: number, y2: number, type: ShapeType) => {
    const updatedElement = createElement(id, x1, y1, x2, y2, type);

    const elementsCopy = [...elements];
    elementsCopy[id] = updatedElement;
    setElements(elementsCopy);
  };

  const canvasPoint = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    };
  };

  const handleMouseDown = (event: MouseEvent<HTMLCanvasElement>) => {
    const { x: clientX, y: clientY } = canvasPoint(event);
    if (tool === "selection") {
      const element = getElementAtPosition(clientX, clientY, elements);
      if (element) {
        const offsetX = clientX - element.x1;
        const offsetY = clientY - element.y1;
        setSelectedElement({ ...element, offsetX, offsetY });

        if (element.position === "inside") {
          setAction("moving");
        } else {
          setAction("resizing");
        }
      }
    } else {
      const id = elements.length;
      const element = createElement(
        id,
        clientX,
        clientY,
        clientX,
        clientY,
        tool,
      );
      setElements((prevState) => [...prevState, element]);
      setAction("drawing");
    }
  };

  const handleMouseUp = () => {
    if (action === "drawing" || action === "resizing") {
      const id = action === "resizing" ? selectedElement?.id : elements.length - 1;
      const element = id === undefined ? undefined : elements[id];
      if (element) {
        const { x1, y1, x2, y2 } = adjustElementCoordinates(element);
        updateElement(element.id, x1, y1, x2, y2, element.type);
      }
    }
    setAction("none");
    setSelectedElement(null);
  };

  const handleMouseMove = (event: MouseEvent<HTMLCanvasElement>) => {
    const { x: clientX, y: clientY } = canvasPoint(event);

    if (tool === "selection") {
      const element = getElementAtPosition(clientX, clientY, elements);
      event.currentTarget.style.cursor = element
        ? cursorForPosition(element.position)
        : "default";
    }
    if (action === "drawing") {
      const index = elements.length - 1;
      const { x1, y1, type } = elements[index];
      updateElement(index, x1, y1, clientX, clientY, type);
    } else if (action === "moving" && selectedElement) {
      const { id, x1, x2, y1, y2, type, offsetX, offsetY } = selectedElement;
      const width = x2 - x1;
      const height = y2 - y1;
      const newX1 = clientX - offsetX;
      const newY1 = clientY - offsetY;
      updateElement(id, newX1, newY1, newX1 + width, newY1 + height, type);
    } else if (action === "resizing" && selectedElement && selectedElement.position !== "inside") {
      const { id, type, position, ...coordinates } = selectedElement;
      const { x1, y1, x2, y2 } = resizedCoordinates(
        clientX,
        clientY,
        position,
        coordinates,
      );
      updateElement(id, x1, y1, x2, y2, type);
    }
  };

  return (
    <div className="">
      <div className="" style={{ position: "fixed" }}>
        <input
          type="radio"
          id="selection"
          checked={tool === "selection"}
          onChange={() => setTool("selection")}
        />
        <label htmlFor="selection">Selection</label>
        <input
          type="radio"
          id="line"
          checked={tool === "line"}
          onChange={() => setTool("line")}
        />
        <label htmlFor="line">Line</label>

        <input
          type="radio"
          id="rectangle"
          checked={tool === "rectangle"}
          onChange={() => setTool("rectangle")}
        />
        <label htmlFor="rectangle">Rectangle</label>

        <canvas
          id={"canvas"}
          width={window.innerWidth}
          height={window.innerHeight}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onMouseMove={handleMouseMove}
        >
          Canvas
        </canvas>
      </div>
    </div>
  );
};

export default App;
