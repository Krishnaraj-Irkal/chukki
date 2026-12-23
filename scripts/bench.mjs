import {buildPaths,getPaths} from "../src/utils/drawElement.ts";
import assert from "node:assert/strict";

const strokes = Array.from({length:1000},(_,index) => ({
  type:"pencil",
  id:String(index),
  width:2,
  color:"#222444",
  points:Array.from({length:48},(_,x)=>({x:x*4,y:index+Math.sin(x/6)*16})),
}));

function pass(make) {
  let length=0;
  for(const shape of strokes) length += make(shape)[0].d.length;
  return length;
}

function median(make) {
  const times = [];
  for(let i =0;i<11;i++) {
    const start = performance.now();
    pass(make);
    times.push(performance.now()-start);
  }
  return times.sort((a,b)=>a-b)[5];
}

assert.equal(pass(buildPaths),pass(getPaths));
const uncached = median(buildPaths);
const cached = median(getPaths);
console.log("Media Path preparation for 1,000 unchanged strokes (48 points each, 11 passes)");
console.log(`Rebuild:${uncached.toFixed(3)} ms | Reused: ${cached.toFixed(3)} ms`)