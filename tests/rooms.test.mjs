import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "vite";
import { WebSocket } from "ws";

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

function open(id, origin = "http://" + host) {
  const ws = new WebSocket("ws://" + host + "/chukki-live/" + id, { origin });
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
  send({ type: "join", seed: initial });
  return { ws, take, send, closed };
}

test("clients exchange edits and late joiners get the same board", options, async () => {
  const room = crypto.randomUUID();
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
  const room = crypto.randomUUID();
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
  const room = crypto.randomUUID();
  const a = await join(room, big);
  assert.deepEqual((await a.take("board")).board, big);
});

test("invalid edits close the sender and leave the room unchanged", options, async () => {
  const room = crypto.randomUUID();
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
  const a = await join(crypto.randomUUID(), seed);
  await a.take("board");
  a.ws.send("ping");
  await a.take("pong");
  for (let i = 0; i < 400; i++)
    a.send({ type: "edit", patch: { put: [], remove: [], title: "t" + i } });
  assert.deepEqual(await a.closed, [1008, "Too many edits at once"]);
});
