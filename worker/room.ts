import { DurableObject } from "cloudflare:workers";
import { applyPatch, isBoard, isPatch } from "../src/utils/board.ts";
import type { Board } from "../src/types/canvas.ts";
import { roomId } from "../src/utils/roomLink.ts";

const LIMIT = 4 * 1024 * 1024;
const CHUNK = 1024 * 1024; // One stored value can hold at most 2 MB.
const ROOM_TTL = 30 * 60 * 1000;
const SILENT = 3 * 60 * 1000;
const MAX_PEOPLE = 20;
const BURST = 120;
const EDITS_PER_SECOND = 20;
const COST_UNIT = 64 * 1024; // Every 64 KB costs as much as one more edit.

/** Kept with each socket, so it survives while the room sleeps. */
type Member = {
  viewer: boolean;
  joinedAt?: number;
  openedAt?: number;
  visitor?: string;
  room?: string;
};

type Join = { type?: string; seed?: unknown; key?: unknown };

const details = (ws: WebSocket) =>
  (ws.deserializeAttachment() ?? { viewer: true }) as Member;

/** One live room. Cloudflare runs exactly one of these for each room ID. */
export class Room extends DurableObject<Env> {
  private board?: Board;
  private budgets = new WeakMap<WebSocket, { left: number; at: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answers heartbeats without waking the room.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    ctx.blockConcurrencyWhile(() => this.load());
  }

  async fetch(request: Request): Promise<Response> {
    // Connections that never join must not keep real visitors out.
    const waiting = this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN && !details(ws).joinedAt)
      .sort((a, b) => (details(a).openedAt ?? 0) - (details(b).openedAt ?? 0));
    while (waiting.length >= MAX_PEOPLE)
      waiting.shift()!.close(1013, "Took too long to join");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    // index.ts has already checked that the path is one of the two link types.
    const path = new URL(request.url).pathname;
    server.serializeAttachment({
      viewer: path.startsWith("/chukki-live/view/"),
      room: path.split("/").pop(),
      openedAt: Date.now(),
      visitor: request.headers.get("CF-Connecting-IP") ?? "local",
    } satisfies Member);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return ws.close(1008, "Invalid message");
    if (raw.length > LIMIT) return ws.close(1009, "Message is too large");
    if (!this.spend(ws, raw.length))
      return ws.close(1008, "Too many edits at once");

    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return ws.close(1008, "Invalid message");
    }
    if (!details(ws).joinedAt) return this.join(ws, message);

    if (details(ws).viewer) return ws.close(1008, "This link is view only");
    if (!this.board || message?.type !== "edit" || !isPatch(message.patch))
      return ws.close(1008, "Invalid edit");
    const board = applyPatch(this.board, message.patch);
    if (!this.save(board)) return ws.close(1009, "Room is full");

    const edit = JSON.stringify({ type: "edit", patch: message.patch });
    for (const peer of this.members())
      peer.send(peer === ws ? '{"type":"ack"}' : edit);
  }

  async webSocketClose(ws: WebSocket) {
    await this.leave(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.leave(ws);
  }

  /** Removes silent connections, then deletes the room once nobody is left. */
  async alarm() {
    const wasEmpty = !this.members().length;
    for (const ws of this.members()) {
      const { joinedAt = 0 } = details(ws);
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime();
      if (Date.now() - Math.max(joinedAt, heard ?? 0) < SILENT) continue;
      await this.leave(ws);
      ws.close(1001, "Connection timed out");
    }
    if (wasEmpty) {
      this.board = undefined;
      await this.ctx.storage.deleteAll();
    } else await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  private async join(ws: WebSocket, message: Join) {
    if (message?.type !== "join") return ws.close(1008, "Join first");
    const { viewer, room } = details(ws);
    const seed = viewer ? undefined : message.seed;
    if (!this.board) {
      // The link alone cannot start a room, so an expired link stays expired.
      const { key: secret } = message;
      const creator =
        typeof secret === "string" &&
        secret.length <= 64 &&
        (await roomId(secret)) === room;
      if (!creator || !isBoard(seed))
        return ws.close(1008, "Room expired or not found");
      const key = details(ws).visitor ?? "local";
      const { success } = await this.env.CREATE_LIMIT.limit({ key });
      if (!success)
        return ws.close(1008, "Too many new rooms. Try again in a minute.");
      if (ws.readyState !== WebSocket.OPEN) return;
    }
    const members = this.members();
    // Counted separately, so viewers cannot take the places of editors.
    if (
      members.filter((m) => details(m).viewer === viewer).length >= MAX_PEOPLE
    )
      return ws.close(1008, "This room has too many people");
    // Checked again, because someone else may have created the room meanwhile.
    if (!this.board && !(isBoard(seed) && this.save(seed)))
      return ws.close(1009, "Board is too large");
    ws.serializeAttachment({ viewer, joinedAt: Date.now() } satisfies Member);
    ws.send(JSON.stringify({ type: "board", board: this.board }));
    this.announce();
    if (!members.length) await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  private async leave(ws: WebSocket) {
    if (!details(ws).joinedAt) return;
    ws.serializeAttachment(null);
    this.announce();
    if (!this.members().length)
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  private members() {
    return this.ctx
      .getWebSockets()
      .filter(
        (ws) => ws.readyState === WebSocket.OPEN && !!details(ws).joinedAt,
      );
  }

  private announce() {
    const members = this.members();
    const data = JSON.stringify({ type: "count", count: members.length });
    for (const ws of members) ws.send(data);
  }

  /** Allows short bursts, but stops a script from flooding the room. */
  private spend(ws: WebSocket, size: number) {
    const now = Date.now();
    const last = this.budgets.get(ws) ?? { left: BURST, at: now };
    const refill = ((now - last.at) / 1000) * EDITS_PER_SECOND;
    const left = Math.min(BURST, last.left + refill) - 1 - size / COST_UNIT;
    this.budgets.set(ws, { left, at: now });
    return left >= 0;
  }

  private async load() {
    const count = await this.ctx.storage.get<number>("chunks");
    if (!count) return;
    const keys = Array.from({ length: count }, (_, i) => "board" + i);
    const chunks = await this.ctx.storage.get<Uint8Array>(keys);
    const parts = keys.map((key) => chunks.get(key)!);
    this.board = JSON.parse(await new Blob(parts).text());
  }

  /** Returns false, and changes nothing, when the board is too large. */
  private save(board: Board) {
    const bytes = new TextEncoder().encode(JSON.stringify(board));
    if (board.shapes.length > 10000 || bytes.length > LIMIT - 1024)
      return false;
    const entries: Record<string, number | Uint8Array> = {
      chunks: Math.ceil(bytes.length / CHUNK),
    };
    for (let i = 0; i * CHUNK < bytes.length; i++)
      entries["board" + i] = bytes.slice(i * CHUNK, (i + 1) * CHUNK);
    // Cloudflare holds outgoing messages until this write is safely stored.
    void this.ctx.storage.put(entries);
    this.board = board;
    return true;
  }
}
