// Shared by the browser and tools/build.mjs.
// Each level's content is sealed with that level's own token (the secret in its QR code),
// so reading the page source never reveals riddles, hints or answers for levels he hasn't reached.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function fnv(str) {
  let h = 0x811c9dc5;
  for (const c of enc.encode(str)) {
    h ^= c;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function keystream(token, len) {
  // Two independent 32-bit seeds -> mulberry32 streams xored together.
  let a = parseInt(fnv('ks:a:' + token), 16) | 0;
  let b = parseInt(fnv('ks:b:' + token + ':salt18'), 16) | 0;
  const step = (s) => {
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    a = (a + 0x6d2b79f5) | 0;
    b = (b + 0x2545f491) | 0;
    out[i] = (step(a) ^ (step(b) >>> 8)) & 255;
  }
  return out;
}

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function seal(obj, token) {
  const bytes = enc.encode(JSON.stringify({ ok: 'L18', d: obj }));
  const ks = keystream(token, bytes.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
  return toB64(bytes);
}

export function unseal(b64, token) {
  try {
    const bytes = fromB64(b64);
    const ks = keystream(token, bytes.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= ks[i];
    const parsed = JSON.parse(dec.decode(bytes));
    return parsed.ok === 'L18' ? parsed.d : null;
  } catch {
    return null;
  }
}

export const levelId = (token) => fnv('id:' + token);
export const pinHash = (pin) => fnv('pin:' + pin + ':lvl18');

// Binary media (videos, audio) sealed with a per-file key derived from the level token.
export function sealBytes(bytes, key) {
  const out = new Uint8Array(bytes.length);
  const ks = keystream(key, bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ ks[i];
  return out;
}
export const unsealBytes = sealBytes; // XOR stream: the same operation both ways
export const mediaKey = (token, file) => `${token}|media|${file}`;
