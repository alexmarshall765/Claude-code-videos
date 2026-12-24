// Unpacks the embedded binary data (7 bits per character, see build/encode.py)
export let META, RAW;
const frame = () => new Promise(r => setTimeout(r, 0));
function dec(s, out, o, n) {
  const e = o + n; let i = 0; const L = s.length;
  const c = k => { const v = s.charCodeAt(k); return v < 128 ? v : v === 128 ? 0 : v === 129 ? 13 : 60; };
  while (o < e && i < L) {
    const a = c(i), b = c(i + 1), d = c(i + 2), f = c(i + 3), g = c(i + 4), h = c(i + 5), j = c(i + 6), k = c(i + 7); i += 8;
    out[o] = a << 1 | b >> 6; if (o + 1 < e) out[o + 1] = b << 2 | d >> 5; if (o + 2 < e) out[o + 2] = d << 3 | f >> 4; if (o + 3 < e) out[o + 3] = f << 4 | g >> 3;
    if (o + 4 < e) out[o + 4] = g << 5 | h >> 2; if (o + 5 < e) out[o + 5] = h << 6 | j >> 1; if (o + 6 < e) out[o + 6] = j << 7 | k; o += 7;
  }
}
export async function loadAll(prog) {
  META = JSON.parse(document.getElementById('nb').textContent); RAW = new Uint8Array(META.total); let o = 0;
  for (let i = 0; i < META.len.length; i++) {
    const el = document.getElementById('d' + i); if (!el) throw new Error('The file is incomplete (data block ' + i + ' is missing). Download it again.');
    const s = el.textContent; el.remove(); dec(s, RAW, o, META.len[i]); o += META.len[i]; prog((i + 1) / META.len.length); await frame();
  }
}
export const blob = n => RAW.subarray(META.items[n][0], META.items[n][0] + META.items[n][1]);
export async function inflate(b) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
/** byte-planar typed streams -> typed arrays */
export async function streams(n) {
  const raw = await inflate(blob(n)), h = META[n].h, R = {};
  for (const k in h) {
    const [o, len, t] = h[k];
    if (t[1] === '1') R[k] = t === 'u1' ? raw.slice(o, o + len) : new Int8Array(raw.buffer.slice(o, o + len));
    else { const a = t === 'u2' ? new Uint16Array(len) : new Int16Array(len); for (let i = 0; i < len; i++) a[i] = raw[o + i] | raw[o + len + i] << 8; R[k] = a; }
  }
  return R;
}
export function undelta(a) { let s = 0; for (let i = 0; i < a.length; i++) { s = s + a[i] << 16 >> 16; a[i] = s; } return a; }
export function hash(i) { let x = Math.imul(i + 1, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
