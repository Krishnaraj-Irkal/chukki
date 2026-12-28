// The secret sits after the # in a room link. Browsers never send that part,
// so the server only ever holds scrambled data.

const SECRET = /^[\w-]{43}$/;
export const isSecret = (s: unknown): s is string =>
  typeof s === "string" && SECRET.test(s);

function toBase64(bytes: Uint8Array) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** 256 random bits, written with characters that are safe in a link. */
export const newSecret = () =>
  toBase64(crypto.getRandomValues(new Uint8Array(32)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace("=", "");

/** The kind is locked in, so an edit cannot be passed off as a whole board. */
type Kind = "board" | "edit";

/** Scrambles and unscrambles room data with AES-256-GCM. */
export function createCipher(secret: string) {
  const raw = fromBase64(secret.replaceAll("-", "+").replaceAll("_", "/") + "=");
  const key = crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  const options = (iv: Uint8Array<ArrayBuffer>, kind: Kind) => ({
    name: "AES-GCM",
    iv,
    additionalData: new TextEncoder().encode(kind),
  });
  return {
    async seal(kind: Kind, value: unknown) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        options(iv, kind),
        await key,
        new TextEncoder().encode(JSON.stringify(value)),
      );
      const sealed = new Uint8Array(12 + data.byteLength);
      sealed.set(iv);
      sealed.set(new Uint8Array(data), 12);
      return toBase64(sealed);
    },
    /** Throws if the secret is wrong or the data was changed on the way. */
    async open(kind: Kind, sealed: unknown): Promise<unknown> {
      const bytes = fromBase64(String(sealed));
      const data = await crypto.subtle.decrypt(
        options(bytes.slice(0, 12), kind),
        await key,
        bytes.slice(12),
      );
      return JSON.parse(new TextDecoder().decode(data));
    },
  };
}
