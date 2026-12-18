'use strict';

// Shared mono 16-bit PCM encoder for the player and both export paths.
function pcm(audio, rate) {
  const bytes = 2 * audio.length;
  const file = new Uint8Array(44 + bytes);
  const view = new DataView(file.buffer);
  const text = new TextEncoder();
  file.set(text.encode('RIFF'), 0);
  view.setUint32(4, 36 + bytes, true);
  file.set(text.encode('WAVEfmt '), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  file.set(text.encode('data'), 36);
  view.setUint32(40, bytes, true);
  for (let i = 0; i < audio.length; i++) view.setInt16(44 + 2 * i, audio[i], true);
  return file;
}
module.exports = { pcm };
