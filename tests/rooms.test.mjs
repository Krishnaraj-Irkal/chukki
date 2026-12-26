import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachRooms } from "../server/rooms.ts";
import { resolve } from "node:path";

const seed = { title: "room", shapes: [] };
async function setup(t) {
  const server = createServer();
  attachRooms(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const clients = [];
  t.after(() => {
    for (const ws of clients) ws.terminate();
    server.close();
  });
  const base = "ws://127.0.0.1:" + server.address().port + "/chukki-live/";
  return async (id, initial) => {
    const ws = new WebSocket(base + id);
    clients.push(ws);
    const messages = [];
    let notify;
    ws.on("message", (raw) => {
      messages.push(JSON.parse(raw.toString()));
      notify?.();
    });
    async function take(type) {
      while (!messages.some((m) => m.type === type))
        await new Promise((resolve) => {
          notify = resolve;
        });
      return messages.splice(
        messages.findIndex((m) => m.type === type),
        1,
      )[0];
    }
    await once(ws, "open");
    const send = (message) => ws.send(JSON.stringify(message));
    send({ type: "join", seed: initial });
    return { take, send, ws };
  };
}

test(
  "two clients exchange edits, acknowledge writes and share a consistent late-join snapshot",
  { timeout: 5000 },
  async (t) => {
    const join = await setup(t);
    const room = crypto.randomUUID();
    const a = await join(room, seed);
    assert.deepEqual((await a.take("board")).board, seed);
    const b = await join(room);
    assert.equal((await b.take("count")).count, 2);
    const shape = {
      id: "dot",
      type: "pencil",
      points: [{ x: 3, y: 4 }],
      width: 2,
      color: "#339922",
    };
    const first = { put: [shape], remove: [] };
    const second = { put: [], remove: [], title: "Shared" };
    a.send({ type: "edit", patch: first });
    b.send({ type: "edit", patch: second });
    assert.deepEqual((await a.take("edit")).patch, second);
    assert.deepEqual((await b.take("edit")).patch, first);
    await Promise.all([a.take("ack"), b.take("ack")]);
    const c = await join(room);
    assert.deepEqual((await c.take("board")).board, {
      title: "Shared",
      shapes: [shape],
    });
    const separate = await join(crypto.randomUUID(), seed);
    assert.deepEqual((await separate.take("board")).board, seed);
  },
);

test(
  "invalid edits close the sender and leave the room unchanged",
  { timeout: 5000 },
  async (t) => {
    const join = await setup(t);
    const room = crypto.randomUUID();
    const a = await join(room, seed);
    await a.take("board");
    const closed = once(a.ws, "close");
    a.send({ type: "edit", patch: { put: [{ id: 123 }], remove: [] } });
    assert.equal((await closed)[0], 1008);
    const b = await join(room);
    assert.deepEqual((await b.take("board")).board, seed);
  },
);

test(
  "an unknown invitation cannot silently create an empty replacement room",
  { timeout: 5000 },
  async (t) => {
    const join = await setup(t);
    const a = await join(crypto.randomUUID());
    assert.equal((await once(a.ws, "close"))[0], 1008);
  },
);
