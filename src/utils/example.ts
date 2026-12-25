import type { Board, Point, Shape } from "../types/canvas";
import { measureTextShape,createElement } from "./createElement";

export function example(ctx: CanvasRenderingContext2D): Board {
  const shapes: Shape[] = [];

  function stroke(points: number[][], color: string, width = 1) {
    const path: Point[] = [];
    points.forEach(([x, y], index) => {
      const [px, py] = points[index - 1] ?? [x, y];
      const samples = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 5));
      for (let i = 1; i <= samples; i++)
        path.push({ x: px + ((x - px) * i) / samples, y: py + ((y - py) * i) / samples })
    });
    shapes.push({ type: "pencil", id: crypto.randomUUID(), color, width, points: path });
  }

  function label(text: string, x: number, y: number, color: string, width = 2) {
    const s = createElement("text", { x, y }, { color, width });
    if (s.type !== "text") return;
    const measured = measureTextShape(s, text, ctx);
    const half = (measured.x2 - x) / 2;
    shapes.push({ ...measured, x1: x - half, x2: x + half });
  }

  const ink = "#302c49";
  const purple = "#7351e9";
  label("From idea to launch",320,-94,ink,5);
  stroke(
    [
      [223,-44],
      [268,-46],
      [341,-46],
      [408,-43],
    ],
    purple,
  );
  const cards = [
    {x:80,color:"#b07019", fill:"#fff1bd",name:"Sketch", text:"Explore ideas"},
    { x: 320, color: purple, fill: "#e6dfff", name: "Build", text: "Try it out" },
    { x: 560, color: "#10816d", fill: "#c9f8ea", name: "Launch", text: "Get feedback" },
  ];

  for(const {x,color,fill,name,text} of cards) {
    shapes.push({
      type:"rectangle",
      id:crypto.randomUUID(),
      x1:x-89,
      x2:x+89,
      y1:10,
      y2:138,
      width:2,
      color,
      fill,
    });
    label(name,x,39,color,3);
    label(text,x,83,ink,1);
  }
  for(const x of [180,420]) {
    stroke(
      [
        [x,77],
        [x+12,71],
        [x+29,69],
        [x+43,74],
      ],
      ink,
    );
    stroke(
      [
        [x+34,63],
        [x+44,74],
        [x+33,82],
      ],
      ink,
    );
  }
  stroke(
    [
      [560, 154],
      [552, 184],
      [535, 203],
      [502, 218],
      [435, 237],
      [325, 244],
      [208, 238],
      [141, 226],
      [105, 209],
      [87, 189],
      [80, 159],
    ],
    purple,
  );
  stroke(
    [
      [69, 175],
      [80, 155],
      [94, 173],
    ],
    purple,
  );
  label("Learn & repeat",320,192,purple,1);
  return {title:"From idea to launch", shapes};
}