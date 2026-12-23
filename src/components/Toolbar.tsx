import type { Tool } from "../types/canvas";

type ToolbarProps = {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
};

const tools: { value: Tool; label: string }[] = [
  { value: "selection", label: "Selection" },
  { value: "hand", label: "Pan" },
  { value: "line", label: "Line" },
  { value: "rectangle", label: "Rectangle" },
  { value: "pencil", label: "Pencil" },
  { value: "text", label: "Text" },
];

export function Toolbar({ tool, onToolChange }: ToolbarProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Drawing tools"
      style={{ position: "fixed", zIndex: 2 }}
    >
      {tools.map(({ value, label }) => (
        <label key={value}>
          <input
            type="radio"
            name="drawing-tool"
            id={value}
            value={value}
            checked={tool === value}
            onChange={() => onToolChange(value)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}