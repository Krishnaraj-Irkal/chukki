interface Env {
  JOIN_LIMIT: RateLimit;
  CREATE_LIMIT: RateLimit;
  EDIT_LIMIT: RateLimit;
}

declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("./index.ts");
    durableNamespaces: "Room"
  }
}