import { closeCode, visitorKey } from "./limits.ts";
import { Room } from "./room.ts";
import { viewId } from "../src/utils/roomLink.ts";

export { Room };

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const edit = url.pathname.match(
      /^\/chukki-live\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/,
    )?.[1];
    const view = url.pathname.match(
      /^\/chukki-live\/view\/([a-f0-9]{64})$/,
    )?.[1];
    if (!edit && !view) return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Expected a WebSocket", { status: 426 });
    if (request.headers.get("Origin") !== url.origin)
      return new Response("Forbidden", { status: 403 });

    const visitor = visitorKey(request.headers.get("CF-Connecting-IP"));
    const { success } = await env.JOIN_LIMIT.limit({ key: visitor });
    if (!success) return new Response("Too many requests", { status: 429 });

    // Both links lead to the same room. The room reads the role from the path.
    const name = view ?? (await viewId(edit!));
    try {
      return await ctx.exports.Room.getByName(name).fetch(request);
    } catch (error) {
      // Browsers cannot see why a connection failed, so open one to explain.
      const { 0: client, 1: server } = new WebSocketPair();
      server.accept();
      server.close(closeCode(error), "Live rooms are unavailable");
      return new Response(null, { status: 101, webSocket: client });
    }
  },
} satisfies ExportedHandler<Env>;