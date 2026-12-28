/** Tells the browser that today's free Cloudflare limit is used up. */
export const PAUSED = 4001;

/** Quota errors last until midnight UTC. Anything else is worth a retry. */
export const closeCode = (error: unknown) =>
  /free tier|exceeded/i.test(String(error)) ? PAUSED : 1011;

/**
 * Names a visitor for the rate limits. One IPv6 customer owns at least a /64
 * block of addresses, so the whole block counts as one visitor.
 */
export function visitorKey(ip: string | null) {
  if (!ip?.includes(":")) return ip ?? "local";
  const [head, tail] = ip.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  if (tail !== undefined)
    while (groups.length + end.length < 8) groups.push("0");
  return [...groups, ...end]
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":");
}
