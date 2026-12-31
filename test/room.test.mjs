// Made-up talking in made-up rooms, so the right answer is known.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RATE, judge, listen } from '../room.js';
import { inRoom, talk, withNoise } from './made-up-talk.mjs';

const ROOMS = [ // name, seconds until a sound has died away, how many dB the voice is above the room, echo
  ['microphone at the mouth, bedroom', 0.3, 18, 'little'], ['microphone close, living room', 0.4, 14, 'little'],
  ['laptop, furnished room', 0.4, 3, 'some'], ['laptop, office', 0.6, 2, 'some'],
  ['across a kitchen', 0.8, -4, 'a lot'], ['hall', 1.5, -3, 'a lot'], ['church', 2.5, -8, 'a lot'],
];

for (const [name, dies, direct, echo] of ROOMS) test(`${name}: ${echo} echo`, () => {
  for (const voice of [1, 2, 3]) for (const under of [45, 26]) {
    const { sound } = inRoom(talk(13, voice), { dies, direct }, voice + 9);
    assert.equal(judge(listen(withNoise(sound, under, voice, voice % 2 === 0))).echo, echo);
  }
});
test('loud noise is called noise, not echo', () => {
  const { sound } = inRoom(talk(13, 1), { dies: 0.4, direct: 3 }, 10), answer = judge(listen(withNoise(sound, 8, 1)));
  assert.equal(answer.noise, 'a lot'); assert.notEqual(answer.echo, 'a lot');
});
test('nothing is said when there is nothing to hear', () => {
  assert.equal(listen(talk(5, 1)).why, 'short');
  assert.equal(listen(new Float32Array(RATE * 10)).why, 'silent');
  assert.equal(listen(Float32Array.from({ length: RATE * 10 }, (_, i) => Math.sin(i / 4) / 3)).why, 'flat');
});
