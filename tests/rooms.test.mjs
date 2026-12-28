import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "vite";
import { WebSocket } from "ws";
import { applyChecked } from "../src/utils/board.ts";
import { createCipher, newSecret } from "../src/utils/encryption.ts";
import { roomId, viewId } from "../src/utils/roomLink.ts";
import { closeCode, visitorKey } from "../worker/limits.ts";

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
const cipher = createCipher(newSecret());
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

let visitors = 0;
// New addresses each run, because the limits remember visitors for a minute.
const network = "10." + Math.floor(Math.random() * 256) + ".";

/** Each connection counts as a new visitor, unless the test names one. */
function open(id, origin = "http://" + host, visitor = network + "0." + ++visitors) {
  const ws = new WebSocket("ws://" + host + "/chukki-live/" + id, {
    origin,
    headers: { "CF-Connecting-IP": visitor },
  });
  clients.push(ws);
  return ws;
}

/** Turns a room's answer into the board that a browser would show. */
async function unlock({ board, edits }) {
  let next = await cipher.open("board", board);
  for (const edit of edits) {
    const patch = await cipher.open("edit", edit).catch(() => undefined);
    next = applyChecked(next, patch) ?? next;
  }
  return next;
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
    const [message] = messages.splice(
      messages.findIndex((m) => m.type === type),
      1,
    );
    if (type === "board")
      return { board: await unlock(message), edits: message.edits };
    if (type === "edit") return { patch: await cipher.open("edit", message.data) };
    return message;
  }
  const closed = once(ws, "close").then(([code, why]) => [code, String(why)]);
  await once(ws, "open");
  const send = (message) => ws.send(JSON.stringify(message));
  const edit = async (patch) =>
    send({ type: "edit", data: await cipher.seal("edit", patch) });
  send({
    type: "join",
    data: initial && (await cipher.seal("board", initial)),
    key: keys.get(id),
  });
  return { ws, take, send, edit, closed };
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
  await a.edit(first);
  await b.edit(second);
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
  await a.edit({ put: [dot("kept")], remove: [] });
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

test("unscrambled edits close the sender and leave the room unchanged", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  a.send({ type: "edit", data: { put: [], remove: [] } });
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
  const data = await cipher.seal("edit", { put: [], remove: [] });
  for (let i = 0; i < 400; i++) a.send({ type: "edit", data });
  assert.deepEqual(await a.closed, [1008, "Too many edits at once"]);
});

test("silent connections cannot lock people out of a room", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  const silent = [];
  for (let i = 0; i < 40; i++) {
    const ws = open(room, undefined, network + "1." + (i % 2));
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
  const data = await cipher.seal("edit", patch);
  for (let i = 0; i < 20; i++) a.send({ type: "edit", data });
  assert.deepEqual(await a.closed, [1008, "Too many edits at once"]);
});

test("one visitor cannot create rooms without limit", options, async () => {
  const reasons = [];
  const data = await cipher.seal("board", seed);
  for (let i = 0; i < 15; i++) {
    const room = await newRoom();
    const ws = open(room, undefined, network + "2.1");
    await once(ws, "open");
    ws.send(JSON.stringify({ type: "join", data, key: keys.get(room) }));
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
  await editor.edit(patch);
  assert.deepEqual((await viewer.take("edit")).patch, patch);

  await viewer.edit({ put: [], remove: ["live"] });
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

test("a long list of edits is swapped for a fresh board", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  const b = await join(room);
  await b.take("board");
  const points = Array.from({ length: 12000 }, (_, i) => ({ x: i + 0.25, y: i }));
  const shapes = ["a", "b"].map((id) => ({ ...dot(id), points }));
  let tidy;
  for (const shape of shapes) {
    await a.edit({ put: [shape], remove: [] });
    ({ tidy } = await a.take("ack"));
  }
  assert.equal(tidy, 2);
  // Someone else edits before the fresh board arrives. That edit must survive.
  await b.edit({ put: [], remove: [], title: "Later" });
  await b.take("ack");
  const data = await cipher.seal("board", { title: "room", shapes });
  b.send({ type: "tidy", seq: 2, data: await cipher.seal("board", seed) });
  a.send({ type: "tidy", seq: 2, data });
  await b.edit({ put: [dot("c")], remove: [] });
  await b.take("ack");
  await a.edit({ put: [], remove: ["a"] });
  await a.take("ack");
  const c = await join(room);
  const { board, edits } = await c.take("board");
  assert.equal(edits.length, 3);
  assert.deepEqual(board, { title: "Later", shapes: [shapes[1], dot("c")] });
});

test("browsers skip edits that are broken or against the rules", options, async () => {
  const room = await newRoom();
  const a = await join(room, seed);
  await a.take("board");
  await a.edit({ put: [{ id: 123 }], remove: [] });
  a.send({ type: "edit", data: await createCipher(newSecret()).seal("edit", {}) });
  a.send({ type: "edit", data: await cipher.seal("board", seed) });
  await a.edit({ put: [dot("good")], remove: [] });
  for (let i = 0; i < 4; i++) await a.take("ack");
  const b = await join(room);
  assert.deepEqual((await b.take("board")).board, { ...seed, shapes: [dot("good")] });
});

test("encryption uses a fresh pattern each time and detects changes", async () => {
  const first = await cipher.seal("edit", { a: "é✏️" });
  assert.notEqual(first, await cipher.seal("edit", { a: "é✏️" }));
  assert.deepEqual(await cipher.open("edit", first), { a: "é✏️" });
  await assert.rejects(cipher.open("board", first));
  const changed = first.slice(0, 20) + (first[20] === "A" ? "B" : "A") + first.slice(21);
  await assert.rejects(cipher.open("edit", changed));
  await assert.rejects(createCipher(newSecret()).open("edit", first));
});

test("one visitor shares an edit limit across all connections", options, async () => {
  const data = await cipher.seal("edit", { put: [], remove: [] });
  const sockets = [];
  for (let i = 0; i < 5; i++) {
    const room = await newRoom();
    const ws = open(room, undefined, network + "3.1");
    await once(ws, "open");
    ws.send(JSON.stringify({
      type: "join",
      data: await cipher.seal("board", seed),
      key: keys.get(room),
    }));
    await once(ws, "message");
    sockets.push(ws);
  }
  const closed = Promise.race(sockets.map((ws) => once(ws, "close")));
  for (const ws of sockets)
    for (let i = 0; i < 290; i++) ws.send(JSON.stringify({ type: "edit", data }));
  assert.equal((await closed)[0], 1013);
});

test("an IPv6 block counts as one visitor", () => {
  assert.equal(visitorKey("203.0.113.7"), "203.0.113.7");
  assert.equal(visitorKey(null), "local");
  assert.equal(visitorKey("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2");
  assert.equal(visitorKey("2001:DB8:1:2::9"), "2001:db8:1:2");
  assert.equal(visitorKey("2001:0db8::1"), "2001:db8:0:0");
  assert.notEqual(visitorKey("2001:db8:1:3::9"), visitorKey("2001:db8:1:2::9"));
});

test("only a used-up free limit pauses rooms", () => {
  const quota = "Exceeded allowed rows written in Durable Objects free tier.";
  assert.equal(closeCode(new Error(quota)), 4001);
  assert.equal(closeCode(new Error("Network connection lost.")), 1011);
});
