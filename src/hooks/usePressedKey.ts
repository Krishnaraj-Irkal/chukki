import { useEffect, useRef } from "react"

export const usePressedKeys = (code: string) => {
  const pressed = useRef(false)

  useEffect(() => {
    const release = () => {
      pressed.current = false;
    };

    const onDown = (e: KeyboardEvent) => {
      if (e.code !== code || e.repeat || e.defaultPrevented) return;

      if (e.target instanceof HTMLTextAreaElement) return;

      pressed.current = true;
    };

    const onUp = (event: KeyboardEvent) => {
      if (event.code === code) release();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", release);
    return () => {

      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", release);

      release();
    };
  }, [code]);

  return pressed;
}

export const hasCtrlOrCmd = (event: KeyboardEvent | WheelEvent) => {
  return event.ctrlKey || event.metaKey;
}