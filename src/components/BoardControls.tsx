type BoardControlsProps = {
  scale: number;
  onZoom: (delta: number) => void;
  onResetZoom: () => void;
  onUndo: () => void;
  onRedo: () => void;
};

const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
});

export function BoardControls({
  scale,
  onZoom,
  onResetZoom,
  onUndo,
  onRedo,
}: BoardControlsProps) {
  const zoomLabel = percent.format(scale);

  return (
    <div
      role="group"
      aria-label="Board controls"
      style={{
        position: "fixed",
        bottom: 0,
        zIndex: 2,
        padding: 10,
        display: "flex",
        gap: 4,
      }}
    >
      <button
        type="button"
        aria-label="Zoom out"
        onClick={() => onZoom(-0.1)}
      >
        −
      </button>

      <button
        type="button"
        aria-label={`Reset zoom to 100%, currently ${zoomLabel}`}
        onClick={onResetZoom}
      >
        {zoomLabel}
      </button>

      <button
        type="button"
        aria-label="Zoom in"
        onClick={() => onZoom(0.1)}
      >
        +
      </button>

      <button type="button" onClick={onUndo}>
        Undo
      </button>

      <button type="button" onClick={onRedo}>
        Redo
      </button>
    </div>
  );
}