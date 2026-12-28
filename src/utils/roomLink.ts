async function hash(text: string) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// SHA-256 only works one way, so nobody can go back from right to left:
// creator's key -> edit ID -> view-only ID

/** The edit ID for a creator's key. Only the key can start the room. */
export async function roomId(key: string) {
  const h = await hash("chukki-room:" + key);
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    h.slice(12, 16),
    h.slice(16, 20),
    h.slice(20, 32),
  ].join("-");
}

/** The view-only ID for an edit ID. */
export const viewId = (room: string) => hash("chukki-view:" + room);
