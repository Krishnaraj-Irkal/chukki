import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "vite";
import { WebSocket } from "ws";
import { roomId, viewId } from "../src/utils/roomLink.ts";

const seed = { title: "room", shapes: [] };
const options = { timeout: 15000 };
const dot = (id, x = 3) => ({
  id,
  type: "pencil",
  points: [{ x, y: 4 }],
  width: 2,
  color: "#339922",
});
const clients = [];
const keys = new Map();
async function newRoom() {
  const key = crypto.randomUUID();
  const room = await roomId(key);
  keys.set(room, key);
  return room;
}
let server, host;

before(async () => {
  server = await createServer({
    logLevel: "error",
    server: { host: "127.0.0.1", port: 5197, strictPort: true },
  });
  await server.listen();
  host = "127.0.0.1:5197";
});
after(async () => {
  for (const ws of clients) ws.terminate();
  await server.close();
});

function open(id, origin = "http://" + host, visitor = "10.0.0.1") {
  const ws = new WebSocket("ws://" + host + "/chukki-live/" + id, {
    origin,
    headers: { "CF-Connecting-IP": visitor },
  });
  clients.push(ws);
  return ws;
}

async function join(id, initial) {
  const ws = open(id);
  const messages = [];
  let notify;
  ws.on("message", (raw) => {
    const text = raw.toString();
    messages.push(text === "pong" ? { type: "pong" } : JSON.parse(text));
    notify?.();
  });
  async function take(type) {
    while (!messages.some((m) => m.type === type))
      await new Promise((resolve) => (notify = resolve));
    return messages.splice(
      messages.findIndex((m) => m.type === type),
      1,
    )[0];
  }
  const closed = once(ws, "close").then(([code, why]) => [code, String(why)]);
  await once(ws, "open");
  const send = (message) => ws.send(JSON.stringify(message));
  send({ type: "join", seed: initial, key: keys.get(id) });
  return { ws, take, send, closed };
}

test("clients exchange edits and late joiners get the same board", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  assert.deepEqual((await a.take("board")).board, seed);
  const b = await join(room);
  await b.take("board");
  assert.equal((await b.take("count")).count, 2);
  const first = { put: [dot("dot")], remove: [] };
  const second = { put: [], remove: [], title: "Shared" };
  a.send({ type: "edit", patch: first });
  b.send({ type: "edit", patch: second });
  assert.deepEqual((await a.take("edit")).patch, second);
  assert.deepEqual((await b.take("edit")).patch, first);
  await Promise.all([a.take("ack"), b.take("ack")]);
  const c = await join(room);
  assert.deepEqual((await c.take("board")).board, {
    title: "Shared",
    shapes: [dot("dot")],
  });
});

test("a room keeps its board after everyone disconnects", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  a.send({ type: "edit", patch: { put: [dot("kept")], remove: [] } });
  await a.take("ack");
  a.ws.close();
  await a.closed;
  const b = await join(room);
  assert.equal((await b.take("board")).board.shapes[0].id, "kept");
  assert.equal((await b.take("count")).count, 1);
});

test("a board larger than one storage value can be shared", options, async () => {
  const points = Array.from({ length: 40000 }, (_, i) => ({ x: i + 0.25, y: i }));
  const big = { title: "Büro ✏️", shapes: ["a", "b"].map((id) => ({ ...dot(id), points })) };
  const room = await newRoom();
  const a = await join(room, big);
  assert.deepEqual((await a.take("board")).board, big);
});

test("invalid edits close the sender and leave the room unchanged", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  a.send({ type: "edit", patch: { put: [{ id: 123 }], remove: [] } });
  assert.equal((await a.closed)[0], 1008);
  const b = await join(room);
  assert.deepEqual((await b.take("board")).board, seed);
});

test("an unknown link cannot create an empty room", options, async () => {
  const a = await join(crypto.randomUUID());
  assert.deepEqual(await a.closed, [1008, "Room expired or not found"]);
});

test("other websites and malformed room IDs are refused", options, async () => {
  const [foreign] = await once(
    open(crypto.randomUUID(), "https://evil.example"),
    "error",
  );
  assert.match(foreign.message, /403/);
  const [malformed] = await once(open("-".repeat(36)), "error");
  assert.match(malformed.message, /404/);
});

test("heartbeats are answered and a flood is cut off", options, async () => {
  const a = await join(await newRoom(), seed);
  await a.take("board");
  a.ws.send("ping");
  await a.take("pong");
  for (let i = 0; i < 400; i++)
    a.send({ type: "edit", patch: { put: [], remove: [], title: "t" + i } });
  assert.deepEqual(await a.closed, [1008, "Too many edits at once"]);
});

test("silent connections cannot lock people out of a room", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  const silent = [];
  for (let i = 0; i < 40; i++) {
    const ws = open(room, undefined, "10.0.1." + (i % 2));
    await once(ws, "open");
    silent.push(ws);
  }
  const b = await join(room);
  assert.deepEqual((await b.take("board")).board, seed);
  assert.equal(silent[39].readyState, WebSocket.OPEN);
  assert.equal(a.ws.readyState, WebSocket.OPEN);
});

test("very large edits use up the limit faster", options, async () => {
  const a = await join(await newRoom(), seed);
  await a.take("board");
  const points = Array.from({ length: 45000 }, (_, i) => ({ x: i + 0.123456, y: i }));
  const patch = { put: [{ ...dot("big"), points }], remove: [] };
  for (let i = 0; i < 20; i++) a.send({ type: "edit", patch });
  assert.deepEqual(await a.closed, [1008, "Too many edits at once"]);
});

test("one visitor cannot create rooms without limit", options, async () => {
  const reasons = [];
  for (let i = 0; i < 15; i++) {
    const room = await newRoom();
    const ws = open(room, undefined, "10.0.2.1");
    await once(ws, "open");
    ws.send(JSON.stringify({ type: "join", seed, key: keys.get(room) }));
    const reply = await Promise.race([
      once(ws, "message").then(() => "joined"),
      once(ws, "close").then(([, why]) => String(why)),
    ]);
    reasons.push(reply);
  }
  assert.equal(reasons[0], "joined");
  assert.equal(reasons.at(-1), "Too many new rooms. Try again in a minute.");
});

test("a view-only link shows live edits but cannot change the board", options, async () => {
  const room = await newRoom();
  const view = "view/" + (await viewId(room));
  const early = await join(view, seed);
  assert.deepEqual(await early.closed, [1008, "Room expired or not found"]);

  const editor = await join(room, seed);
  await editor.take("board");
  const viewer = await join(view);
  assert.deepEqual((await viewer.take("board")).board, seed);
  const patch = { put: [dot("live")], remove: [] };
  editor.send({ type: "edit", patch });
  assert.deepEqual((await viewer.take("edit")).patch, patch);

  viewer.send({ type: "edit", patch: { put: [], remove: ["live"] } });
  assert.deepEqual(await viewer.closed, [1008, "This link is view only"]);
  const later = await join(room);
  assert.equal((await later.take("board")).board.shapes[0].id, "live");
});

test("a link cannot start a room without its creator's key", options, async () => {
  const room = await newRoom();
  const key = keys.get(room);
  for (const wrong of [undefined, room, crypto.randomUUID(), 5, "x".repeat(100)]) {
    keys.set(room, wrong);
    const visitor = await join(room, seed);
    assert.deepEqual(await visitor.closed, [1008, "Room expired or not found"]);
  }
  keys.set(room, key);
  const creator = await join(room, seed);
  assert.deepEqual((await creator.take("board")).board, seed);
  keys.delete(room);
  const friend = await join(room);
  assert.deepEqual((await friend.take("board")).board, seed);
});
