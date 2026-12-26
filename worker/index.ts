import { Room } from "./room.ts";

export {Room};

export default {
  async fetch(request,env,ctx): Promise<Response> {
    const url = new URL(request.url);
    const id = url.pathname.match(
      /^\/chukki-live\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/,
    )?.[1];
    if(!id) return new Response("Not found", { status:404});
    if(request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Expected a WebSocket", {status:426});
    if(request.headers.get("Origin") !== url.origin)
      return new Response("Forbidden", {status:403});

    const visitor = request.headers.get("CF-Connecting-IP") ?? "local";
    const {success} = await env.JOIN_LIMIT.limit({key:visitor});
    if(!success) return new Response("Too many requests", {status:429});

    return ctx.exports.Room.getByName(id).fetch(request);
  }
} satisfies ExportedHandler<Env>;