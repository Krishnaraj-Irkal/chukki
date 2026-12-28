export async function viewId(room:string) {
  const bytes = new TextEncoder().encode("chukki-view:"+room);
  const hash = await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),(b) =>
    b.toString(16).padStart(2,"0"),
  ).join("")
}