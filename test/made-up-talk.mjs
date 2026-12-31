// Made-up talking in a made-up room, so the right answer is known exactly. Nothing here is a recording of anybody.
const RATE = 16000;
export function dice(seed) { let a = seed >>> 0; const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.bell = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(2 * Math.PI * f()); return f; }

/** Syllables with a pitch and three resonances, hissing sounds, words that fade or stop dead, and pauses for breath. */
export function talk(seconds, seed, { stops = 0.35 } = {}) {
  const r = dice(seed), out = new Float32Array(seconds * RATE), pitch = 95 + 130 * r(); let at = 0.3 * RATE | 0, left = 4 + r() * 10 | 0;
  while (at < out.length) {
    const hiss = r() < 0.25, long = (hiss ? 0.06 + 0.08 * r() : 0.09 + 0.16 * r()) * RATE | 0, rise = (0.008 + 0.03 * r()) * RATE, fall = (r() < stops ? 0.004 + 0.012 * r() : 0.03 + 0.09 * r()) * RATE;
    const loud = (hiss ? 0.09 : 0.25) * 10 ** (-9 * r() / 20), tone = pitch * (0.85 + 0.3 * r()), rooms = hiss ? [[3000 + 2500 * r(), 1400]] : [[300 + 500 * r(), 90], [900 + 1400 * r(), 130], [2400 + 900 * r(), 200], [3500 + 700 * r(), 300]];
    const bit = new Float64Array(long); for (let i = 0, ph = 0; i < long; i++) { ph += tone * (1 - 0.1 * i / long) / RATE; if (hiss) bit[i] = r.bell(); else { if (ph >= 1) { ph -= 1; bit[i] = 1; } bit[i] += 0.015 * r.bell(); } }
    const sum = new Float64Array(long);
    rooms.forEach(([f, w], k) => { const g = Math.exp(-Math.PI * w / RATE), c = 2 * g * Math.cos(2 * Math.PI * f / RATE), s = 0.7 ** k; let a = 0, b = 0; for (let i = 0; i < long; i++) { const v = bit[i] + c * a - g * g * b; b = a; a = v; sum[i] += v * s * (1 - g); } });
    let e = 0; for (const v of sum) e += v * v; const scale = loud / Math.sqrt(e / long + 1e-12);
    for (let i = 0; i < long && at + i < out.length; i++) out[at + i] += sum[i] * scale * Math.min(1, i / rise, (long - i) / fall);
    at += long + (r() < 0.45 ? 0.02 + 0.07 * r() : 0) * RATE | 0; if (!--left) { at += (0.35 + 0.9 * r()) * RATE | 0; left = 4 + r() * 10 | 0; }
  }
  return out;
}

const fft = (re, im, back) => { // in place, any power of two
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  const turn = (back ? 2 : -2) * Math.PI / n, C = Float64Array.from({ length: n / 2 }, (_, k) => Math.cos(turn * k)), S = Float64Array.from({ length: n / 2 }, (_, k) => Math.sin(turn * k));
  for (let h = 1, step = n / 2; h < n; h *= 2, step /= 2) for (let from = 0; from < n; from += 2 * h) for (let k = 0, a = from; k < h; k++, a++) { const c = C[k * step], s = S[k * step], q = a + h, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[a] - x; im[q] = im[a] - y; re[a] += x; im[a] += y; }
};
/** The voice as heard in a room. `dies`: seconds until a sound has fallen 60 dB. `direct`: how many dB the straight sound is above the room's answer: closer microphone, larger number.
 *  Also says `clear`: how many dB the first twentieth of a second is above everything later (C50 in books on rooms). That is what the checker tries to hear. */
export function inRoom(x, { dies, direct }, seed) {
  const r = dice(seed), long = Math.ceil(dies * 1.1 * RATE), h = new Float64Array(long); let e = 0;
  for (let i = 32; i < long; i++) { h[i] = r.bell() * 10 ** (-3 * i / RATE / dies); e += h[i] ** 2; }
  const g = Math.sqrt(10 ** (-direct / 10) / e); let early = 1, late = 0; for (let i = 0; i < long; i++) { h[i] *= g; if (i < 0.05 * RATE) early += h[i] ** 2; else late += h[i] ** 2; } h[0] = 1;
  const n = 2 ** Math.ceil(Math.log2(x.length + long)), a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n); a.set(x); c.set(h); fft(a, b); fft(c, d);
  for (let i = 0; i < n; i++) { const p = a[i] * c[i] - b[i] * d[i]; b[i] = a[i] * d[i] + b[i] * c[i]; a[i] = p; } fft(a, b, true);
  return { sound: Float32Array.from(a.subarray(0, x.length), (v) => v / n), clear: 10 * Math.log10(early / late) };
}
/** Adds noise this many dB under the voice (measured where the voice is). `dull` noise is a fan or traffic, otherwise it hisses. */
export function withNoise(x, under, seed, dull = true) {
  const r = dice(seed), out = Float32Array.from(x), bed = new Float64Array(x.length); let e = 0, m = 0, a = 0; for (const v of x) if (Math.abs(v) > 0.01) { e += v * v; m++; }
  let z = 0; for (let i = 0; i < x.length; i++) { a = dull ? 0.9 * a + r.bell() : r.bell(); bed[i] = a; z += a * a; }
  const g = Math.sqrt(e / m / (z / x.length)) * 10 ** (-under / 20); for (let i = 0; i < x.length; i++) out[i] += bed[i] * g; return out;
}
/** A WAV file, 16 bits, one or more channels that are the same. */
export function wav(x, rate = RATE, channels = 1) {
  const b = Buffer.alloc(44 + x.length * 2 * channels); b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * channels, 28); b.writeUInt16LE(2 * channels, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < x.length; i++) for (let c = 0; c < channels; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + (i * channels + c) * 2); return b;
}
