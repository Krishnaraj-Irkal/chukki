import type { ViteDevServer } from "vite";
import { WebSocketServer, WebSocket } from "ws";
import { applyPatch, isBoard, isPatch } from "../src/utils/board.ts";
import type { Board } from "../src/types/canvas.ts";

const LIMIT = 4 * 1024 * 1024;
const ROOM_TTL = 30 * 60 * 1000;
type Room = { board: Board; clients: Set<WebSocket>; expiry?: NodeJS.Timeout };

export function attachRooms(server: NonNullable<ViteDevServer["httpServer"]>) {
  const rooms = new Map<string, Room>();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LIMIT });
  server.on("upgrade", (request, socket, head) => {
    const match = request.url?.match(/^\/chukki-live\/([a-f0-9-]{36})$/);
    if (!match) return;
    const origin = request.headers.origin;
    if (
      origin &&
      ![
        "http://" + request.headers.host,
        "https://" + request.headers.host,
      ].includes(origin)
    ) {
      socket.destory();
      return;
    }
    const id = match[1];
    sockets.handleUpgrade(request, socket, head, (client) => {
      let room: Room | undefined;
      function broadcast(message: object) {
        const data = JSON.stringify(message);
        for (const peer of room?.clients ?? [])
          if (peer.readyState === WebSocket.OPEN) peer.send(data);
      }
      client.on("error", () => client.terminate());
      client.on("close", () => {
        if (!room) return;
        room.clients.delete(client);
        broadcast({ type: "count", count: room.clients.size });
        if (!room.clients.size)
          room.expiry = setTimeout(() => rooms.delete(id), ROOM_TTL).unref();
      });
      client.on("message", (raw) => {
        try {
          const message = JSON.parse(raw.toString());
          if (!room) {
            if (message.type !== "join")
              return client.close(1008, "Join first");
            let target = rooms.get(id);
            if (!target) {
              if (!isBoard(message.seed))
                return client.close(1008, "Room expired or not found");
              if (rooms.size >= 64)
                return client.close(1013, "Room limit reached");
              target = { board: message.seed, clients: new Set() };
              rooms.set(id, target);
            }
            room = target;
            clearTimeout(room.expiry);
            room.clients.add(client);
            client.send(JSON.stringify({ type: "board", board: room.board }));
            broadcast({ type: "count", count: room.clients.size });
            return;
          }
          if (message.type !== "edit" || !isPatch(message.patch))
            return client.close(1008, "Invalid edit");
          const board = applyPatch(room.board, message.patch);
          if (
            board.shapes.length > 10000 ||
            Buffer.byteLength(JSON.stringify(board)) > LIMIT - 1024
          )
            return client.close(1009, "Room is full");
          room.board = board;

          for (const peer of room.clients) {
            if (peer.readyState !== WebSocket.OPEN) continue;
            peer.send(
              JSON.stringify(
                peer === client
                  ? { type: "ack" }
                  : { type: "edit", patch: message.patch },
              ),
            );
          }
        } catch {
          client.close(1008, "Invalid message");
        }
      });
    });
  });
  server.on("close", () => {
    for(const room of rooms.values()) clearTimeout(room.expiry);
    sockets.close();
    rooms.clear();
  })
}
