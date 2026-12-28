import { DurableObject } from "cloudflare:workers";
import { roomId } from "../src/utils/roomLink.ts";
import { closeCode, visitorKey } from "./limits.ts";

// The server cannot read boards or edits. It stores them scrambled, keeps
// them in order and decides who may send them. Browsers check the contents.

const LIMIT = 6 * 1024 * 1024; // A 4 MiB board, scrambled and sent as text.
const ROOM_LIMIT = 2 * LIMIT;
const CHUNK = 1024 * 1024; // One stored value can hold at most 2 MB.
const TIDY_COUNT = 200; // Ask for a fresh board after this many edits...
const TIDY_SIZE = 512 * 1024; // ...or this much data.
const TIDY_WAIT = 5000;
const ROOM_TTL = 30 * 60 * 1000;
const SILENT = 3 * 60 * 1000;
const MAX_PEOPLE = 20;
const BURST = 300;
const EDITS_PER_SECOND = 5;
const COST_UNIT = 24 * 1024; // Every 24 KB costs as much as one more edit.

/** Kept with each socket, so it survives while the room sleeps. */
type Member = {
  viewer: boolean;
  joinedAt?: number;
  openedAt?: number;
  visitor?: string;
  room?: string;
};
type Message = { type?: string; data?: unknown; key?: unknown; seq?: unknown };
/** What is stored: one board, then every edit made after it. */
type Log = { seq: number; board: number; edits: number; count: number };
type Row = { seq: number; board: number; data: string };

const details = (ws: WebSocket) =>
  (ws.deserializeAttachment() ?? { viewer: true }) as Member;
const isSealed = (data: unknown): data is string =>
  typeof data === "string" && /^[A-Za-z0-9+/]{38,}={0,2}$/.test(data);

/** One live room. Cloudflare runs exactly one of these for each room ID. */
export class Room extends DurableObject<Env> {
  private log?: Log;
  private asked?: { ws: WebSocket; seq: number; at: number };
  private budgets = new WeakMap<WebSocket, { left: number; at: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answers heartbeats without waking the room.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    this.load();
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
      visitor: visitorKey(request.headers.get("CF-Connecting-IP")),
    } satisfies Member);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try {
      await this.receive(ws, raw);
    } catch (error) {
      ws.close(closeCode(error), "Live rooms are unavailable");
    }
  }

  private async receive(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return ws.close(1008, "Invalid message");
    if (raw.length > LIMIT) return ws.close(1009, "Message is too large");
    // A board the room asked for is free. Anything else uses up the limit.
    const answer =
      this.asked?.ws === ws && raw.startsWith('{"type":"tidy"')
        ? this.asked
        : undefined;
    if (!answer && !this.spend(ws, raw.length))
      return ws.close(1008, "Too many edits at once");

    let message: Message;
    try {
      message = JSON.parse(raw);
    } catch {
      return ws.close(1008, "Invalid message");
    }
    if (!details(ws).joinedAt) return this.join(ws, message);
    if (details(ws).viewer) return ws.close(1008, "This link is view only");
    if (!this.log || !isSealed(message?.data))
      return ws.close(1008, "Invalid edit");

    if (message.type === "tidy") {
      // Late or unexpected answers are ignored.
      if (!answer || message.seq !== answer.seq) return;
      this.asked = undefined;
      this.replace(answer.seq, message.data);
    } else if (message.type === "edit") {
      if (!this.append(message.data)) return ws.close(1009, "Room is full");
      const ack = JSON.stringify({ type: "ack", tidy: this.askToTidy(ws) });
      const edit = JSON.stringify({ type: "edit", data: message.data });
      for (const peer of this.members()) peer.send(peer === ws ? ack : edit);
      this.ctx.waitUntil(this.countEdit(ws));
    } else ws.close(1008, "Invalid edit");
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
      this.log = undefined;
      await this.ctx.storage.deleteAll();
    } else await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  private async join(ws: WebSocket, message: Message) {
    if (message?.type !== "join") return ws.close(1008, "Join first");
    const { viewer, room, visitor } = details(ws);
    const { data, key } = message;
    if (!this.log) {
      // The link alone cannot start a room, so an expired link stays expired.
      const creator =
        !viewer &&
        typeof key === "string" &&
        key.length <= 64 &&
        (await roomId(key)) === room;
      if (!creator || !isSealed(data))
        return ws.close(1008, "Room expired or not found");
      const { success } = await this.env.CREATE_LIMIT.limit({
        key: visitor ?? "local",
      });
      if (!success)
        return ws.close(1008, "Too many new rooms. Try again in a minute.");
      if (ws.readyState !== WebSocket.OPEN) return;
      // Checked again, because the creator may have connected twice.
      if (!this.log) this.start(data);
    }
    const members = this.members();
    // Counted separately, so viewers cannot take the places of editors.
    if (
      members.filter((m) => details(m).viewer === viewer).length >= MAX_PEOPLE
    )
      return ws.close(1008, "This room has too many people");
    ws.serializeAttachment({
      viewer,
      visitor,
      joinedAt: Date.now(),
    } satisfies Member);
    ws.send(JSON.stringify({ type: "board", ...this.read() }));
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

  /**
   * Limits one visitor across all rooms and connections. It runs after the
   * edit, because waiting for the answer first could put edits out of order.
   */
  private async countEdit(ws: WebSocket) {
    const key = details(ws).visitor ?? "local";
    const { success } = await this.env.EDIT_LIMIT.limit({ key });
    if (!success) ws.close(1013, "Too many edits. Try again in a minute.");
  }

  /** Picks up where the room left off after it has been asleep. */
  private load() {
    const { sql } = this.ctx.storage;
    const table = sql.exec(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'log'",
    );
    if (!table.toArray().length) return;
    this.log = sql
      .exec<Log>(
        `SELECT MAX(seq) AS seq,
          SUM(CASE WHEN board = 1 THEN LENGTH(data) ELSE 0 END) AS board,
          SUM(CASE WHEN board = 0 THEN LENGTH(data) ELSE 0 END) AS edits,
          COUNT(DISTINCT CASE WHEN board = 0 THEN seq END) AS count
        FROM log`,
      )
      .one();
  }

  private start(data: string) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        `CREATE TABLE log (seq INTEGER, part INTEGER, board INTEGER, data TEXT,
          PRIMARY KEY (seq, part)) WITHOUT ROWID`,
      );
      this.write(0, true, data);
    });
    this.log = { seq: 0, board: data.length, edits: 0, count: 0 };
  }

  // Cloudflare holds outgoing messages until writes are safely stored.
  private write(seq: number, board: boolean, data: string) {
    for (let part = 0; part * CHUNK < data.length; part++)
      this.ctx.storage.sql.exec(
        "INSERT INTO log VALUES (?, ?, ?, ?)",
        seq,
        part,
        board ? 1 : 0,
        data.slice(part * CHUNK, (part + 1) * CHUNK),
      );
  }

  private append(data: string) {
    const log = this.log!;
    if (log.board + log.edits + data.length > ROOM_LIMIT) return false;
    this.ctx.storage.transactionSync(() => this.write(log.seq + 1, false, data));
    log.seq++;
    log.count++;
    log.edits += data.length;
    return true;
  }

  /** Returns the edit number that the sender's fresh board should include. */
  private askToTidy(ws: WebSocket) {
    const { seq, board, edits, count } = this.log!;
    if (count < TIDY_COUNT && edits < Math.max(TIDY_SIZE, board)) return;
    if (this.asked && Date.now() - this.asked.at < TIDY_WAIT) return;
    this.asked = { ws, seq, at: Date.now() };
    return seq;
  }

  /** Swaps the old board and the edits up to `seq` for one fresh board. */
  private replace(seq: number, data: string) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec("DELETE FROM log WHERE seq <= ?", seq);
      this.write(seq, true, data);
    });
    this.load();
  }

  private read() {
    const rows = this.ctx.storage.sql.exec<Row>(
      "SELECT seq, board, data FROM log ORDER BY seq, part",
    );
    let board = "";
    const edits = new Map<number, string>();
    for (const row of rows) {
      if (row.board) board += row.data;
      else edits.set(row.seq, (edits.get(row.seq) ?? "") + row.data);
    }
    return { board, edits: [...edits.values()] };
  }
}
