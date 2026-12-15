import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pianoRehearsal} from '../web/piano.mjs';

test('selection is separate from confirmation, including misses and a late second note', () => {
  let state;
  const piano = pianoRehearsal(next => { state = next; });
  assert.deepEqual(state.steps, [60, 64, 67]);
  piano.play(60, 0);
  piano.play(65, .3);
  assert.equal(state.count, 0);
  assert.match(state.message, /Expected E4/);
  [60, 64, 67].forEach((n, i) => piano.play(n, 1 + .4 * i));
  assert.equal(state.id, 'confirm');
  assert.equal(state.count, 0);
  piano.play(64, 2);
  piano.expire(3.61);
  assert.equal(state.count, 0);
  piano.play(64, 4);
  assert.equal(state.id, 'confirm');
  piano.play(64, 4.4);
  assert.equal(state.id, 'card1');
  assert.match(state.message, /Confirmed/);
});

test('MIDI handles channels, repeated keys and both forms of note release', () => {
  let state;
  const piano = pianoRehearsal(next => { state = next; });
  let timeStamp = 0;
  const send = (...bytes) => piano.midi({data:Uint8Array.from(bytes), timeStamp:timeStamp += 100});
  send(0x91, 60, 92);
  send(0xb1, 64, 127); // sustain
  send(0xf8);          // clock
  send(0x91, 60, 88);  // still down
  assert.equal(state.count, 1);
  send(0x91, 64, 72);
  send(0x91, 67, 84);
  assert.equal(state.id, 'confirm');
  send(0x91, 64, 0);
  send(0x91, 64, 80);
  send(0x91, 64, 87);
  assert.equal(state.count, 1);
  send(0x81, 64, 16);
  send(0x91, 64, 95);
  assert.match(state.message, /Confirmed/);
  piano.reset();
  send(0x91, 60, 92);
  assert.equal(state.count, 1);
  piano.reset();
  assert.equal(state.count, 0);
});
