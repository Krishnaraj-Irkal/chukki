import {useEffect,useRef} from "react";
import { X } from "lucide-react";

export type Panel = "help" | "clear";
const shortcuts = [
  ["Select / pan", "V / H"],
  ["Pencil / line", "P / L"],
  ["Rectangle / text", "R / T"],
  ["Select multiple", "Shift + click or drag a box"],
  ["Select all", "Ctrl / ⌘ + A"],
  ["Undo / redo", "Ctrl / ⌘ + Z / Shift Z"],
  ["Delete selection", "Delete"],
  ["Pan", "Space + drag or scroll"],
  ["Zoom", "Ctrl / ⌘ + scroll"],
  ["Fit drawing", "F"],
  ["Ignore snapping", "Hold Alt"],
  ["Cancel / return to select", "Esc"],
];


export function Dialog({panel,close,clear}:{panel:Panel;close:()=>void;clear:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal()},[]);
  return <dialog ref={ref} onCancel={close} aria-labelledby="panel-title">
    <section>
      <button className="close" onClick={close} aria-label="Close"><X/></button>
      <h2 id="panel-title">{panel==="help"?"Keyboard shortcuts":"Clear this board?"}</h2>
      {panel==="help" ? shortcuts.map(([action,key])=><div className="shortcut" key={action}><span>{action}</span><kbd>{key}</kbd></div>) :
        <><p>You can undo this change.</p><footer><button className="outline" onClick={close}>Cancel</button><button className="primary red" onClick={clear}>Clear board</button></footer></>}
    </section>
  </dialog>
}