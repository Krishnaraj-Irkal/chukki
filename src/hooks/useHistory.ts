import {useState} from "react";
import type {Shape} from "../types/canvas"

export const useHistory = (initialState: Shape[]) => {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState([initialState]); // will be story array of history here in the form of [{1},{2}]

  const setState = (
    action: Shape[] | ((prev: Shape[]) => Shape[]),
    overwrite: boolean = false,
  ) => {
    const newState =
      typeof action === "function" ? action(history[index]) : action;
    if (overwrite) {
      const historyCopy = [...history];
      historyCopy[index] = newState;
      setHistory(historyCopy);
    } else {
      const updatedState = [...history.slice(0, index + 1)];
      setHistory([...updatedState, newState]);
      setIndex((prevIndex) => prevIndex + 1);
    }
  };

  const undo = () => index > 0 && setIndex((prevIndex) => prevIndex - 1);
  const redo = () =>
    index < history.length - 1 && setIndex((prevIndex) => prevIndex + 1);

  return [history[index], setState, undo, redo] as const;
};
