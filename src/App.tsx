import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import rough from "roughjs";
import type { Tool, ShapeType, Action, Shape, SelectedShape } from "./legacy/types/canvas";
import { useHistory } from "./legacy/hooks/useHistory";
import { usePressedKeys, hasCtrlOrCmd } from "./hooks/usePressedKey";
import {
  getElementAtPosition,
  adjustElementCoordinates,
  cursorForPosition,
  resizedCoordinates,
} from "./legacy/utils/geometry";
import { createElement } from "./legacy/utils/createElement";
import { drawElement, getTextFont, LINE_HEIGHT } from "./legacy/utils/drawElement";
import { Toolbar } from "./components/Toolbar";
import { BoardControls } from "./components/BoardControls";

const MIN_SCALE = 0.1;
const MAX_SCALE = 20;

function clampScale(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function getViewportSize() {
  return { width: window.innerWidth, height: window.innerHeight };
}

const App = () => {
  const [elements, setElements, undo, redo] = useHistory([]);
  const [action, setAction] = useState<Action>("none");
  const [tool, setTool] = useState<Tool>("text");
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [startPanMousePosition, setStartPanMousePosition] = useState({ x: 0, y: 0 });
  const [selectedElement, setSelectedElement] = useState<SelectedShape | null>(null);
  const [scale, setScale] = useState(1);
  const [viewport, setViewport] = useState(getViewportSize);
  const spacePressed = usePressedKeys("Space");

  const hasUndoStep = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  function saveUpdate(next: Shape[]) {
    setElements(next, hasUndoStep.current);
    hasUndoStep.current = true;
  }

  const editingText =
    action === "writing" && selectedElement?.type === "text" ? selectedElement : null;

  const translateX = panOffset.x * scale - (viewport.width * (scale - 1)) / 2;
  const translateY = panOffset.y * scale - (viewport.height * (scale - 1)) / 2;

  useEffect(() => {
    const handleResize = () => setViewport(getViewportSize());
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const roughCanvas = rough.canvas(canvas);
    context.clearRect(0, 0, viewport.width, viewport.height);

    context.save();
    context.translate(translateX, translateY);
    context.scale(scale, scale);

    elements.forEach((element) => {
      // The textarea displays the active text while it is being edited.
      if (editingText?.id === element.id) return;
      drawElement(roughCanvas, context, element);
    });
    context.restore();
  }, [elements, editingText, viewport, scale, translateX, translateY]);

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
    setScale((prev) => clampScale(prev + delta));
  };

  useEffect(() => {
    const panOrZoomFunction = (event: WheelEvent) => {
      if (hasCtrlOrCmd(event)) {
        event.preventDefault();
        const newScale = clampScale(scale - event.deltaY * 0.001);
        // Keep the point under the cursor steady as the scale changes.
        const fromCenterX = event.clientX - viewport.width / 2;
        const fromCenterY = event.clientY - viewport.height / 2;
        setScale(newScale);
        setPanOffset({
          x: panOffset.x + fromCenterX * (1 / newScale - 1 / scale),
          y: panOffset.y + fromCenterY * (1 / newScale - 1 / scale),
        });
      } else {
        setPanOffset((prev) => ({
          x: prev.x - event.deltaX / scale,
          y: prev.y - event.deltaY / scale,
        }));
      }
    };

    document.addEventListener("wheel", panOrZoomFunction, { passive: false });
    return () => {
      document.removeEventListener("wheel", panOrZoomFunction);
    };
  }, [scale, panOffset, viewport]);

  useEffect(() => {
    if (!editingText) return;
    // Wait for the click that opened the editor to finish before focusing it.
    const timer = window.setTimeout(() => {
      textAreaRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editingText]);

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
        const context = canvasRef.current?.getContext("2d");
        if (context && options) {
          context.font = getTextFont();
          const lines = options.text.split("\n");
          const widths = lines.map((line) => context.measureText(line).width);
          elementsCopy[id] = {
            id,
            type: "text",
            x1,
            y1,
            x2: x1 + Math.max(...widths),
            y2: y1 + lines.length * LINE_HEIGHT,
            text: options.text,
          };
        }
        break;
      }

      default:
        throw new Error(`Type not recognised: ${type}`);
    }
    saveUpdate(elementsCopy);
  };

  const getMouseCoordinates = (event: React.MouseEvent<HTMLCanvasElement>) => {
    return {
      clientX: (event.clientX - translateX) / scale,
      clientY: (event.clientY - translateY) / scale,
    };
  };

  const handleMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (action === "writing") return;
    const { clientX, clientY } = getMouseCoordinates(event);

    if (event.button === 1 || spacePressed.current) {
      setAction("panning");
      setStartPanMousePosition({ x: clientX, y: clientY });
      return;
    }

    if (tool === "selection") {
      const element = getElementAtPosition(clientX, clientY, elements);
      if (!element) return;

      const origin =
        element.type === "pencil" ? element.points[0] : { x: element.x1, y: element.y1 };

      setSelectedElement({
        ...element,
        offsetX: clientX - origin.x,
        offsetY: clientY - origin.y,
      });
      hasUndoStep.current = false;
      setAction(element.position === "inside" ? "moving" : "resizing");
      return;
    }

    const id = elements.length;
    const element = createElement(id, clientX, clientY, clientX, clientY, tool);
    setElements((prevState) => [...prevState, element]);
    hasUndoStep.current = true;
    setSelectedElement({
      ...element,
      position: null,
      offsetX: 0,
      offsetY: 0,
    });
    setAction(tool === "text" ? "writing" : "drawing");
  };

  const handleMouseUp = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { clientX, clientY } = getMouseCoordinates(event);
    if (selectedElement) {
      if (
        selectedElement.type === "text" &&
        clientX - selectedElement.offsetX === selectedElement.x1 &&
        clientY - selectedElement.offsetY === selectedElement.y1
      ) {
        setAction("writing");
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
      event.currentTarget.style.cursor = element ? cursorForPosition(element.position) : "default";
    }
    if (action === "drawing") {
      const index = elements.length - 1;
      const element = elements[index];
      if (element.type === "pencil") {
        updateElement(index, 0, 0, clientX, clientY, "pencil"); // pencil ignores x1, y1
      } else {
        updateElement(index, element.x1, element.y1, clientX, clientY, element.type);
      }
    } else if (action === "moving" && selectedElement) {
      if (selectedElement.type === "pencil") {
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
        const options =
          selectedElement.type === "text" ? { text: selectedElement.text } : undefined;
        updateElement(id, newX1, newY1, newX1 + width, newY1 + height, type, options);
      }
    } else if (
      action === "resizing" &&
      selectedElement &&
      (selectedElement.type === "line" || selectedElement.type === "rectangle")
    ) {
      const { id, type, position, ...coordinates } = selectedElement;
      const newCoordinates = resizedCoordinates(clientX, clientY, position, coordinates);
      if (!newCoordinates) return;
      const { x1, y1, x2, y2 } = newCoordinates;
      updateElement(id, x1, y1, x2, y2, type);
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    if (!selectedElement || selectedElement.type !== "text") return;
    const { id, x1, y1, type } = selectedElement;
    setAction("none");
    setSelectedElement(null);
    if (event.target.value === selectedElement.text) return;
    updateElement(id, x1, y1, 0, 0, type, { text: event.target.value });
  };

  return (
    <div>
      <Toolbar tool={tool} onToolChange={setTool} />
      <BoardControls
        scale={scale}
        onZoom={onZoom}
        onResetZoom={() => setScale(1)}
        onUndo={undo}
        onRedo={redo}
      />
      {editingText && (
        <textarea
          ref={textAreaRef}
          defaultValue={editingText.text}
          onBlur={handleBlur}
          style={{
            position: "fixed",
            top: (editingText.y1 - 5) * scale + translateY,
            left: editingText.x1 * scale + translateX,
            font: getTextFont(scale),
            lineHeight: `${LINE_HEIGHT * scale}px`,
            margin: 0,
            padding: 0,
            border: 0,
            outline: 0,
            resize: "both",
            overflow: "hidden",
            whiteSpace: "pre",
            background: "transparent",
            zIndex: 2,
          }}
        />
      )}
      <canvas
        ref={canvasRef}
        width={viewport.width}
        height={viewport.height}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        style={{ position: "fixed", inset: 0, zIndex: 1 }}
      >
        Canvas
      </canvas>
    </div>
  );
};

export default App;
