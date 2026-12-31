// <room-check></room-check>: talk for 20 seconds and see how much the room echoes.
// The sound is measured in this browser and never sent anywhere.
import { RATE, judge, listen } from './room.js';

const SECONDS = 20;
const CLOSER = 'Move the microphone closer. At half the distance your voice is twice as strong, and the ';

/** What we say about a room, and what to do about it. */
function words({ echo, noise }) {
  const noisy = noise === 'some' || noise === 'a lot';
  const quieter = CLOSER + 'noise stays the same. Then switch off what hums, like a fan or an air conditioner.';
  if (echo === null) return ['Too noisy to hear the room.', quieter];
  if (echo === 'little') return noisy ? ['It’s noise, not echo.', quieter] : ['Your room is fine.', 'There’s little echo and little noise. Nothing to fix.'];
  if (echo === 'some') return noise === 'a lot' ? ['It’s mostly noise.', quieter] : ['There’s some echo.', CLOSER + 'echo stays the same.'];
  return ['There’s a lot of echo.', CLOSER + 'echo stays the same. Then put something thick and soft around you: an open wardrobe full of clothes, a duvet, a sofa.'];
}

const CANT = {
  short: 'It needs the full 20 seconds.',
  silent: 'No sound came from the microphone. It may be muted, or it may be the wrong one.',
  flat: 'We couldn’t hear anybody talking. Come closer to the microphone, and talk the whole time.',
  cleaned: 'Something on your device takes the room out of the sound, so we can’t hear it. Switch off noise removal or Voice Isolation for your microphone, then check again.',
  NotAllowedError: 'The browser didn’t let us use the microphone. Allow it for this page, then check again.',
  NotFoundError: 'No microphone found. Plug one in, then check again.',
  NotReadableError: 'Another program is using the microphone. Close it, then check again.',
  other: 'The microphone didn’t start. Check again, or open this page in Chrome.',
};

/** iPhones, and Safari on a Mac, clean the sound even when a page asks them not to. Then a bad room sounds fine, so we don't answer there. */
function elsewhere() {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return ['Open this on your computer.', 'Use the one you’ll record on. A phone can clean up the sound by itself, and then we can’t hear your room.'];
  if (/AppleWebKit/.test(ua) && !/Chrome\//.test(ua)) return ['Open this page in Chrome.', 'Safari changes the sound of the microphone, so we can’t hear your room here. Edge works too.'];
  return null;
}

/** 20 seconds from the microphone, with the browser's own cleaning off, or it hides the echo we want to hear. */
async function record(heard, stopped) {
  const context = new AudioContext();
  context.resume();
  let stream, watch;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const track = stream.getAudioTracks()[0], set = track.getSettings?.() ?? {}, need = SECONDS * context.sampleRate;
    await context.audioWorklet.addModule(new URL('./microphone.js', import.meta.url));
    const node = new AudioWorkletNode(context, 'microphone', { channelCount: 1, channelCountMode: 'explicit' });
    const bits = [];
    let got = 0, last = performance.now();
    heard(0, track.label);
    await new Promise((done, fail) => {
      stopped(() => fail(new DOMException('', 'AbortError')));
      track.onended = () => fail(new Error('switched off'));
      watch = setInterval(() => { if (performance.now() - last > 4000) fail(new Error('no more sound')); }, 1000);
      node.port.onmessage = ({ data }) => {
        bits.push(data); got += data.length; last = performance.now();
        heard(got / need, track.label);
        if (got >= need) done();
      };
      context.createMediaStreamSource(stream).connect(node).connect(context.destination); // plays nothing, the node only listens
    });
    const sound = new Float32Array(got);
    let at = 0;
    for (const bit of bits) { sound.set(bit, at); at += bit.length; }
    return { sound, rate: context.sampleRate, name: track.label, cleaned: set.echoCancellation === true || set.noiseSuppression === true };
  } finally {
    clearInterval(watch);
    for (const track of stream?.getTracks() ?? []) { track.onended = null; track.stop(); }
    context.close();
  }
}

/** Leaves out the silence a microphone sends while it wakes up, and brings the sound to RATE. */
async function ready({ sound, rate }) {
  const first = sound.findIndex((v) => Math.abs(v) > 1e-6);
  const awake = first < 1 ? sound : sound.subarray(Math.min(first + Math.round(rate * 0.3), sound.length - 1));
  const context = new OfflineAudioContext(1, Math.max(1, Math.floor(awake.length * RATE / rate)), RATE);
  const buffer = context.createBuffer(1, awake.length, rate), source = context.createBufferSource();
  buffer.copyToChannel(awake, 0);
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}

const amount = (word, of) => word === 'a lot' ? `a lot of ${of}` : `${word} ${of}`;

/** One line to send to whoever asked: "My room check: some echo, little noise. Microphone: MacBook Air Microphone." */
const line = ({ echo, noise }, name) => `My room check: ${[echo ? amount(echo, 'echo') : 'too noisy to hear the echo', noise && amount(noise, 'noise')].filter(Boolean).join(', ')}.${name ? ` Microphone: ${name}.` : ''}`;

const PAGE = `<style>
:host{display:block;max-width:34em;line-height:1.45}
[hidden]{display:none!important}
h2{margin:0 0 .3em;font-size:1.6em;line-height:1.15}p{margin:0 0 1em}
button{font:inherit;font-weight:600;padding:.6em 1.2em;border:0;border-radius:.6em;background:var(--room-check-colour,#2b1430);color:var(--room-check-text,#fff);cursor:pointer}
button+button{margin-left:.6em}h2:focus{outline:0}button:focus-visible{outline:3px solid currentColor;outline-offset:3px}
progress{display:block;width:100%;margin:0 0 1em;accent-color:var(--room-check-colour,#2b1430)}
.line{padding:.8em 1em;border:1px solid;border-radius:.6em}small{display:block;margin-top:1em}a{color:inherit}
</style>
<h2 tabindex="-1" part="title">Check your room before you record.</h2>
<p id="say" role="status">Sit where you’ll record, with the microphone you’ll use. Talk for 20 seconds, and see how much the room echoes.</p>
<progress max="1" value="0" aria-label="Time talked" hidden></progress>
<p id="line" class="line" hidden></p>
<button type="button" id="go">Start talking</button>
<button type="button" id="copy" hidden>Copy the line</button>
<small id="note">Your browser will ask for the microphone. The sound stays on your device.</small>
<small id="by">Room check by <a href="https://tidybooth.com/?from=room-check" rel="nofollow">Tidybooth</a></small>`;

customElements.define('room-check', class extends HTMLElement {
  #stop = null;

  connectedCallback() {
    if (this.shadowRoot) return;
    this.attachShadow({ mode: 'open' }).innerHTML = PAGE;
    this.#at('by').hidden = this.hasAttribute('plain');
    this.#at('go').onclick = () => this.#stop ? this.#stop() : this.#check();
    this.#at('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(this.#at('line').textContent); this.#at('copy').textContent = 'Copied'; } catch { this.#at('copy').textContent = 'Select the line and copy it'; }
    };
    const away = elsewhere();
    if (away) { this.#say(...away); this.#at('go').hidden = this.#at('note').hidden = true; }
  }

  disconnectedCallback() { this.#stop?.(); }

  #at(id) { return this.shadowRoot.getElementById(id); }
  #say(title, text) { this.shadowRoot.querySelector('h2').textContent = title; this.#at('say').textContent = text; }

  async #check() {
    if (this.busy) return;
    this.busy = true;
    const bar = this.shadowRoot.querySelector('progress'), go = this.#at('go'), note = this.#at('note');
    this.#at('line').hidden = this.#at('copy').hidden = true;
    this.#at('copy').textContent = 'Copy the line';
    try {
      const got = await record((part, name) => {
        if (bar.hidden) { this.#say('Talk now.', 'About anything, in your normal voice. It stops by itself.'); bar.hidden = false; go.textContent = 'Stop'; note.textContent = name ? `Listening to: ${name}` : ''; }
        bar.value = part;
      }, (stop) => { this.#stop = stop; });
      this.#stop = null; // the arithmetic can't be stopped
      const m = listen(await ready(got));
      // No real microphone is this quiet between words. Something silences the gaps, and the echo with them.
      const why = m.why ?? (got.cleaned || m.noise > 65 ? 'cleaned' : null);
      if (why) this.#say('We can’t tell.', CANT[why]);
      else {
        const answer = judge(m);
        this.#say(...words(answer));
        this.#at('line').textContent = line(answer, got.name);
        this.#at('line').hidden = this.#at('copy').hidden = false;
        this.dispatchEvent(new CustomEvent('room-check', { bubbles: true, composed: true, detail: { ...answer, microphone: got.name, drop: m.drop, noiseBelowVoice: m.noise } }));
      }
      note.textContent = 'This is an estimate from 20 seconds. The sound stayed on your device.';
    } catch (e) {
      if (e?.name === 'AbortError') this.#say('Stopped.', CANT.short); else this.#say('We can’t check it yet.', CANT[e?.name] ?? CANT.other);
      note.textContent = 'The sound stays on your device.';
    } finally {
      this.#stop = null; bar.hidden = true; go.textContent = 'Check again'; this.busy = false;
      this.shadowRoot.querySelector('h2').focus({ preventScroll: true });
    }
  }
});
