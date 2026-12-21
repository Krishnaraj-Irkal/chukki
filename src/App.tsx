import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import rough from "roughjs";
import getStroke from "perfect-freehand";
import type { RoughCanvas } from "roughjs/bin/canvas";
import type { Tool, ShapeType, Action, Shape, SelectedShape } from "./types/canvas";
import { useHistory } from "./hooks/useHistory";
import { usePressedKeys, hasCtrlOrCmd } from "./hooks/usePressedKey";
import {
  getElementAtPosition,
  adjustElementCoordinates,
  cursorForPosition,
  resizedCoordinates,
} from "./utils/geometry";

const generator = rough.generator();
const LINE_HEIGHT = 28;

function createElement(
  id: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  type: ShapeType,
) {
  switch (type) {
    case "line":
    case "rectangle": {
      const roughElement =
        type === "line"
          ? generator.line(x1, y1, x2, y2)
          : generator.rectangle(x1, y1, x2 - x1, y2 - y1);
      return { id, x1, y1, x2, y2, type, roughElement };
    }
    case "pencil":
      return { id, type, points: [{ x: x1, y: y1 }] };
    case "text":
      return { id, type, x1, y1, x2, y2, text: "" }
    default:
      throw new Error(`Type of tool not recognised:${type}`);
  }
}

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

const drawElement = (
  roughCanvas: RoughCanvas,
  context: CanvasRenderingContext2D,
  element: Shape,
) => {
  switch (element.type) {
    case "line":
    case "rectangle":
      roughCanvas.draw(element.roughElement);
      break;
    case "pencil": {
      const stroke = getSvgPathFromStroke(getStroke(element.points));
      context.fill(new Path2D(stroke));
      break;
    }
    case "text": {
      context.font = "24px sans-serif";
      context.textBaseline = "top";

      const lines = element.text.split("\n");
      lines.forEach((line, index) => {
        const y = element.y1 + index * LINE_HEIGHT;
        context.fillText(line, element.x1, y)
      })
      break;
    }
    default:
      throw new Error("Type of tool not recognised");
  }
};

const App = () => {
  const [elements, setElements, undo, redo] = useHistory([]);
  const hasUndoStep = useRef(false);
  const [action, setAction] = useState<Action>("none");
  const [tool, setTool] = useState<Tool>("text");
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [startPanMousePosition, setStartPanMousePosition] = useState({ x: 0, y: 0 })
  const [selectedElement, setSelectedElement] = useState<SelectedShape | null>(null);
  const [scale, setScale] = useState(1);
  const spacePressed = usePressedKeys("Space");
  const textAreaRef = useRef<HTMLTextAreaElement>(null)

  function saveUpdate(next: Shape[]) {
    setElements(next, hasUndoStep.current);
    hasUndoStep.current = true;
  }

  const scaleOffset = {
    x: (window.innerWidth * scale - window.innerWidth) / 2,
    y: (window.innerHeight * scale - window.innerHeight) / 2,
  };

  useLayoutEffect(() => {
    const canvas = document.getElementById("canvas") as HTMLCanvasElement;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const roughCanvas = rough.canvas(canvas);
    context.clearRect(0, 0, canvas.width, canvas.height);

    const scaledWidth = canvas.width * scale;
    const scaledHeight = canvas.height * scale;

    const scaleOffsetX = (scaledWidth - canvas.width) / 2;
    const scaleOffsetY = (scaledHeight - canvas.height) / 2;

    context.save();
    context.translate(panOffset.x * scale - scaleOffsetX, panOffset.y * scale - scaleOffsetY);
    context.scale(scale, scale)

    elements.forEach((element) => {
      if (action === "writing" && selectedElement?.id === element.id) return;
      drawElement(roughCanvas, context, element)
    });
    context.restore();
  }, [elements, action, selectedElement, panOffset, scale]);

  useEffect(() => {
    const undoRedoFunction = (event: KeyboardEvent) => {
      if (action !== "none") return;
      if (hasCtrlOrCmd(event) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
    };
    document.addEventListener("keydown", undoRedoFunction);
    return () => {
      document.removeEventListener("keydown", undoRedoFunction);
    };
  }, [undo, redo, action]);

  const onZoom = (delta: number) => {
    setScale(prevState => Math.min(Math.max(prevState + delta, 0.1), 20))
  }

  useEffect(() => {
    const panOrZoomFunction = (event: WheelEvent) => {
      if (hasCtrlOrCmd(event)) {
        event.preventDefault();
        const newScale = Math.min(Math.max(scale - event.deltaY * 0.001, 0.1), 20);
        // how far the mouse is from the middle of the screen
        const fromCenterX = event.clientX - window.innerWidth / 2;
        const fromCenterY = event.clientY - window.innerHeight / 2;
        setScale(newScale);
        setPanOffset({
          x: panOffset.x + fromCenterX * (1 / newScale - 1 / scale),
          y: panOffset.y + fromCenterY * (1 / newScale - 1 / scale),
        });
      } else {
        setPanOffset(prev => ({
          x: prev.x - event.deltaX / scale,
          y: prev.y - event.deltaY / scale,
        }));
      }
    };

    document.addEventListener("wheel", panOrZoomFunction, { passive: false });
    return () => {
      document.removeEventListener("wheel", panOrZoomFunction);
    };
  }, [scale, panOffset]);

  useEffect(() => {
    if (action !== "writing" || !selectedElement || selectedElement.type !== "text") return;
    const text = selectedElement.text;
    setTimeout(() => {
      const textArea = textAreaRef.current;
      if (!textArea) return;
      textArea.focus();
      textArea.value = text;
    }, 0);
  }, [action, selectedElement]);

  const updateElement = (
    id: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    type: ShapeType,
    options?: { text: string },
  ) => {
    const elementsCopy = [...elements];
    switch (type) {
      case "line":
      case "rectangle":
        elementsCopy[id] = createElement(id, x1, y1, x2, y2, type);
        break;
      case "pencil": {
        const element = elementsCopy[id];
        if (element.type === "pencil") {
          elementsCopy[id] = {
            ...element,
            points: [...element.points, { x: x2, y: y2 }],
          };
        }
        break;
      }
      case "text": {
        const canvas = document.getElementById("canvas") as HTMLCanvasElement;
        const context = canvas.getContext("2d")
        if (context && options) {
          const lines = options.text.split("\n");
          const widths = lines.map(
            line => context.measureText(line).width
          );
          elementsCopy[id] = { id, type: "text", x1, y1, x2: x1 + Math.max(...widths), y2: y1 + lines.length * LINE_HEIGHT, text: options.text }
        }
        break;
      }

      default:
        throw new Error(`Type not recognised: ${type}`);
    }
    saveUpdate(elementsCopy);
  };

  const getMouseCoordinates = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const clientX = (event.clientX - panOffset.x * scale + scaleOffset.x) / scale;
    const clientY = (event.clientY - panOffset.y * scale + scaleOffset.y) / scale;
    return { clientX, clientY }
  }

  const handleMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (action === "writing") return;
    const { clientX, clientY } = getMouseCoordinates(event);

    if (event.button === 1 || spacePressed.current) {
      setAction("panning");
      setStartPanMousePosition({ x: clientX, y: clientY });
      return;
    }
    if (tool === "selection") {
      // if we are selecting on a n element setAction(moving)
      const element = getElementAtPosition(clientX, clientY, elements);
      if (element) {
        if (element.type === "pencil") {
          const offsetX = clientX - element.points[0].x;
          const offsetY = clientY - element.points[0].y;
          setSelectedElement({ ...element, offsetX, offsetY })
        } else {
          const offsetX = clientX - element.x1;
          const offsetY = clientY - element.y1;
          setSelectedElement({ ...element, offsetX, offsetY });
        }

        hasUndoStep.current = false;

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
      hasUndoStep.current = true;
      setSelectedElement({
        ...element,
        position: null,
        offsetX: 0,
        offsetY: 0,
      });
      setAction(tool === "text" ? "writing" : "drawing");
    }
  };

  const handleMouseUp = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { clientX, clientY } = getMouseCoordinates(event)
    if (selectedElement) {

      if (selectedElement.type === 'text' && clientX - selectedElement.offsetX === selectedElement.x1 && clientY - selectedElement.offsetY === selectedElement.y1) {
        setAction("writing")
        return;
      }
      const element = elements[selectedElement.id];
      if (
        (action === "drawing" || action === "resizing") &&
        hasUndoStep.current &&
        (element.type === "line" || element.type === "rectangle")
      ) {
        const { x1, y1, x2, y2 } = adjustElementCoordinates(element);
        updateElement(element.id, x1, y1, x2, y2, element.type);
      }
    }
    if (action === "writing") return;

    setAction("none");
    setSelectedElement(null);
  };

  // MOUSE MOVEMENT HANDLER
  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { clientX, clientY } = getMouseCoordinates(event);

    if (action === "panning") {
      const deltaX = clientX - startPanMousePosition.x;
      const deltaY = clientY - startPanMousePosition.y;
      setPanOffset({
        x: panOffset.x + deltaX,
        y: panOffset.y + deltaY,
      });

      return;
    }

    if (tool === "selection") {
      const element = getElementAtPosition(clientX, clientY, elements);
      event.currentTarget.style.cursor = element
        ? cursorForPosition(element.position)
        : "default";
    }
    if (action === "drawing") {
      const index = elements.length - 1;
      const element = elements[index];
      if (element.type === "pencil") {
        updateElement(index, 0, 0, clientX, clientY, "pencil"); // pencil ignores x1, y1
      } else {
        updateElement(
          index,
          element.x1,
          element.y1,
          clientX,
          clientY,
          element.type,
        );
      }
    } else if (
      action === "moving" &&
      selectedElement
    ) {
      if (selectedElement.type === 'pencil') {
        const { id, points, offsetX, offsetY } = selectedElement;
        const dx = clientX - offsetX - points[0].x;
        const dy = clientY - offsetY - points[0].y;
        const elementsCopy = [...elements];
        elementsCopy[id] = {
          id,
          type: "pencil",
          points: points.map((point) => ({ x: point.x + dx, y: point.y + dy })),
        };
        saveUpdate(elementsCopy);
      } else {
        const { id, x1, x2, y1, y2, type, offsetX, offsetY } = selectedElement;
        const width = x2 - x1;
        const height = y2 - y1;
        const newX1 = clientX - offsetX;
        const newY1 = clientY - offsetY;
        const options = selectedElement.type === "text" ? { text: selectedElement.text } : undefined;
        updateElement(id, newX1, newY1, newX1 + width, newY1 + height, type, options);
      }

    } else if (
      action === "resizing" &&
      selectedElement &&
      selectedElement.type !== "pencil" &&
      (selectedElement.type === "line" || selectedElement.type === "rectangle")
    ) {
      const { id, type, position, ...coordinates } = selectedElement;
      const newCoordinates = resizedCoordinates(
        clientX,
        clientY,
        position,
        coordinates,
      );
      if (!newCoordinates) return;
      const { x1, y1, x2, y2 } = newCoordinates;
      updateElement(id, x1, y1, x2, y2, type);
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    if (!selectedElement || selectedElement.type !== "text") return;
    const { id, x1, y1, type } = selectedElement;
    setAction("none");
    setSelectedElement(null)
    if (event.target.value === selectedElement.text) return;
    updateElement(id, x1, y1, 0, 0, type, { text: event.target.value })
  }



  return (
    <div className="">
      <div className="" style={{ position: "fixed", zIndex: 2 }}>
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
        <input
          type="radio"
          id="pencil"
          checked={tool === "pencil"}
          onChange={() => setTool("pencil")}
        />
        <label htmlFor="pencil">Pencil</label>
        <input
          type="radio"
          id="text"
          checked={tool === "text"}
          onChange={() => setTool("text")}
        />
        <label htmlFor="text">Text</label>
      </div>
      <div className="" style={{ position: "fixed", zIndex: 2, bottom: 0, padding: 10 }}>
        <button onClick={() => onZoom(-0.1)}>-</button>
        <span onClick={() => setScale(1)}>{new Intl.NumberFormat("en-US", { style: "percent" }).format(scale)}</span>
        <button onClick={() => onZoom(0.1)}>+</button>
        <span> </span>
        <button onClick={undo}>Undo</button>
        <button onClick={redo}>Redo</button>
      </div>
      {action === "writing" && selectedElement && selectedElement.type === "text" ? (
        <textarea
          ref={textAreaRef}
          onBlur={handleBlur}
          style={{
            position: "fixed",
            top: (selectedElement.y1 - 5) * scale + panOffset.y * scale - scaleOffset.y,
            left: selectedElement.x1 * scale + panOffset.x * scale - scaleOffset.x,
            lineHeight: `${LINE_HEIGHT * scale}px`,
            font: `${24 * scale}px sans-serif`,
            margin: 0,
            padding: 0,
            border: 0,
            outline: 0,
            resize: "both",
            overflow: "hidden",
            whiteSpace: "pre",
            background: "transparent",
            zIndex: 2
          }}
        />
      ) : null}
      <canvas
        id={"canvas"}
        width={window.innerWidth}
        height={window.innerHeight}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        style={{ position: "absolute", zIndex: 1, }}
      >
        Canvas
      </canvas>
    </div>
  );
};

export default App;
