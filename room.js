// Hears how echoey a room is, from somebody talking in it.
// Only arithmetic: no network, no page, no trained model. Works in a browser and in Node.

/** The sound must come at this many samples a second. */
export const RATE = 16000;

const WINDOW = 256;       // 16 ms
const HOP = 64;           // 4 ms, so 250 looks a second
const BEFORE = 10;        // the 40 ms before the voice stops
const AFTER = 13;         // the 50 ms after it
const BANDS = [[500, 1000], [1000, 2000], [2000, 4000], [4000, 7000]]; // Hz
const LOW = [100, 500];   // used for the noise, not for the echo

const decibels = (power) => 10 * Math.log10(power);

/** The value that `part` of the list lies below. 0.9 is loud speech, 0.01 the quietest moment. */
function rank(list, part) {
  const sorted = Float64Array.from(list).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))];
}

/** Moving average, `half` steps to each side. */
function smooth(power, half) {
  const out = new Float64Array(power.length);
  let sum = 0;
  for (let i = -half; i < power.length; i++) {
    sum += (power[i + half] ?? 0) - (power[i - half - 1] ?? 0);
    if (i >= 0) out[i] = Math.max(sum, 0) / (Math.min(power.length - 1, i + half) - Math.max(0, i - half) + 1);
  }
  return out;
}

/** How loud each band is, 250 times a second. The last one is LOW. */
function levels(sound) {
  const all = [...BANDS, LOW];
  const steps = Math.floor((sound.length - WINDOW) / HOP) + 1;
  const out = all.map(() => new Float64Array(steps));
  const re = new Float64Array(WINDOW), im = new Float64Array(WINDOW);
  const hann = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WINDOW));
  const cos = hann.map((_, i) => Math.cos(2 * Math.PI * i / WINDOW));
  const sin = hann.map((_, i) => -Math.sin(2 * Math.PI * i / WINDOW));
  const flip = Uint8Array.from({ length: WINDOW }, (_, i) => {
    let r = 0;
    for (let b = 0; b < 8; b++) r |= (i >> b & 1) << (7 - b);
    return r;
  });
  const bins = all.map((band) => band.map((hz) => Math.round(hz * WINDOW / RATE)));

  for (let t = 0; t < steps; t++) {
    for (let i = 0; i < WINDOW; i++) { re[flip[i]] = sound[t * HOP + i] * hann[i]; im[i] = 0; }
    // An ordinary fast Fourier transform.
    for (let half = 1, step = WINDOW / 2; half < WINDOW; half *= 2, step /= 2) {
      for (let a = 0; a < WINDOW; a += 2 * half) {
        for (let k = 0; k < half; k++) {
          const p = a + k, q = p + half, c = cos[k * step], s = sin[k * step];
          const r = re[q] * c - im[q] * s, i = re[q] * s + im[q] * c;
          re[q] = re[p] - r; im[q] = im[p] - i;
          re[p] += r; im[p] += i;
        }
      }
    }
    bins.forEach(([from, to], b) => {
      let e = 0;
      for (let k = from; k < to; k++) e += re[k] ** 2 + im[k] ** 2;
      out[b][t] = e;
    });
  }
  return out;
}

/** How far one band falls each time the voice stops, in dB. */
function falls(power, top, floor) {
  const before = smooth(power, BEFORE / 2), after = smooth(power, 1), all = new Float64Array(power.length);
  for (let t = BEFORE; t + AFTER < power.length; t++) {
    const was = before[t - BEFORE / 2];
    if (was > top / 16) all[t] = decibels(was / Math.max(after[t + AFTER] - floor, floor / 4));
  }
  // Keep only the steepest point of each stop.
  const found = [];
  for (let t = BEFORE; t + AFTER < power.length; t++) {
    let best = all[t] > 3;
    for (let k = -30; k <= 30 && best; k++) if (all[t + k] > all[t] || (k < 0 && all[t + k] === all[t])) best = false;
    if (best) found.push(all[t]);
  }
  return found;
}

/**
 * Listens to somebody talking. `sound` is a Float32Array of one channel at RATE. 20 seconds are enough.
 *
 * drop:   how many dB the voice falls within 50 ms, where it stops most suddenly.
 *         A mouth can stop that fast. A room can't, so a small drop is echo.
 * noise:  how many dB the voice is above the quietest moment.
 * hidden: noise fills the gaps, so the real drop may be larger than we can see.
 * why:    set when nothing can be said: 'short', 'silent', or 'flat' (nobody stops and starts, as people do when they talk).
 */
export function listen(sound) {
  const seconds = sound.length / RATE;
  if (seconds < 8) return { why: 'short', seconds };

  const bands = levels(sound), low = bands.pop();
  const whole = smooth(low.map((v, t) => bands.reduce((sum, band) => sum + band[t], v / 7)), 18);
  const loud = rank(whole, 0.9);
  if (!(loud > 1e-7)) return { why: 'silent', seconds };
  const noise = Math.min(70, decibels(loud / Math.max(rank(whole, 0.01), loud * 1e-7)));

  const drops = [], hid = [];
  for (const power of bands) {
    const top = rank(power, 0.9), floor = Math.max(rank(smooth(power, 18), 0.01), top * 1e-7);
    const found = falls(power, top, floor);
    if (found.length < Math.max(8, seconds * 0.4)) continue; // too few stops to go by
    const drop = rank(found, 0.85);
    drops.push(drop);
    hid.push(drop > decibels(top / floor) - 3);
  }
  if (noise < 6 || drops.length < 2) return { why: 'flat', seconds, noise };

  const sorted = [...drops].sort((a, b) => a - b), n = sorted.length;
  return {
    seconds, noise, drops,
    drop: (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2,
    hidden: hid.filter(Boolean).length * 2 >= n,
  };
}

/**
 * The numbers in words: 'little', 'some' or 'a lot'. Null where we can't tell.
 * The border at 21 dB was set by ear: one listener, three recordings. The others come from made-up rooms. Change them if your ears disagree.
 */
export function judge({ drop, noise, hidden }) {
  const echo = drop >= 21 ? 'little' : hidden ? null : drop >= 11 ? 'some' : 'a lot';
  const amount = noise >= 32 ? 'little' : noise >= 20 ? 'some' : 'a lot';
  // With a lot of echo the room never gets quiet between words, so what is left there may be the room and not noise.
  return { echo, noise: echo === 'a lot' && amount === 'some' ? null : amount };
}
