import { Check, Hand, MousePointer2, Pencil, Slash, Square, Trash2, Type } from "lucide-react"
import type { Style, Tool } from "../types/canvas"
import { INK } from "../utils/createElement"

const tools = [
  ["selection", "Select", "V", MousePointer2],
  ["hand", "Pan", "H", Hand],
  ["pencil", "Pencil", "P", Pencil],
  ["line", "Line", "L", Slash],
  ["rectangle", "Rectangle", "R", Square],
  ["text", "Text", "T", Type],
] as const;

export function Toolbar({
  tool,
  onToolChange,
}: {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  }) {
  return (
    <div className="toolbar panel" role="group" aria-label="Drawing tools">
      {tools.map(([value, name, key, Icon]) => (
        <button
          type="button"
          key={value}
          aria-label={name}
          data-tip={name + " (" + key + ")"}
          aria-keyshortcuts={key}
          aria-pressed={value === tool}
          onClick={() => onToolChange(value)}
        >
          <Icon size={21} fill={value === "selection" ? "currentColor" : "none"} />
          <span aria-hidden="true">{key}</span>
        </button>
      ))}
    </div>
  )
}

const colors = [
  [INK, "Ink"],
  ["#7351e9", "Violet"],
  ["#3078e9", "Blue"],
  ["#119b80", "Teal"],
  ["#f09430", "Orange"],
  ["#eb5273", "Pink"],
];

export function StyleBar({
  style, change, count, remove,
}: {
  style: Style;
  change: (s: Partial<Style>) => void;
  count: number;
  remove: () => void;
}) {
  return (
    <div className="style panel" role="group" aria-label="Drawing style">
      {colors.map(([color, name]) => (
        <button
          className="swatch"
          key={color}
          data-tip={name}
          aria-label={name}
          aria-pressed={color === style.color}
          onClick={() => change({ color })}
        >
          <span style={{ background: color }}>
            {style.color === color && <Check size={14} strokeWidth={3} />}
          </span>
        </button>
      ))}
      <i />
      {[1, 2, 4, 7, 10, 15].map((width, index) => {
        const name = ["Thin", "Medium", "Thick", "Bold", "Heavy", "Marker"][index];
        return (
          <button
            key={width}
            aria-pressed={width === style.width}
            data-tip={name}
            aria-label={name}
            onClick={() => change({ width })}
          >
            <b style={{ height: width + 0.5 }} />
          </button>
        )
      })}
      {!!count && (
        <>
          <i />
          <button
            className="danger"
            aria-label="Delete selection"
            data-tip={"Delete (" + count + ")"}
            onClick={remove}
          >
            <Trash2 size={17} />
          </button>
        </>
      )}
    </div>
  )
}