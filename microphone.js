// Runs beside the page, in the browser's sound thread, and hands over what the microphone hears. Loaded by room-check.js.
registerProcessor('microphone', class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) this.port.postMessage(input[0].slice()); return true; }
});
