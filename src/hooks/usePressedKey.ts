import { useEffect, useRef } from "react"

export const usePressedKeys = (code: string) => {
  const pressed = useRef(false);

  useEffect(() => {
    const release = () => {
      pressed.current = false;
    };

    function down(e: KeyboardEvent) {
      if (e.code !== code || e.repeat || e.defaultPrevented) return;
      if (
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement
      )
        return;
      pressed.current = true;
    }
    function up(e: KeyboardEvent) {
      if (e.code === code) release();
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
    };
  }, [code]);
  return pressed;
};

export const hasCtrlOrCmd = (event: KeyboardEvent | WheelEvent) =>
  event.ctrlKey || event.metaKey;