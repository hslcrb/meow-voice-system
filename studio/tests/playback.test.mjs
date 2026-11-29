import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as core from '../core.mjs';

test('playback reports the exact active note or a rest at render sample boundaries', () => {
  const notes = [{start: .10002, duration: .2}, {start: .5, duration: .125}, {start: .625, duration: .125}];
  const at = (t) => core.playbackNoteIndex(notes, t, 16000);
  assert.equal(at(-1), -1);
  assert.equal(at(NaN), -1);
  assert.equal(at(1599 / 16000), -1);
  assert.equal(at(.1), 0);
  assert.equal(at(1600.5 / 16000), 0);
  assert.equal(at(.3), -1);
  assert.equal(at(.49), -1);
  assert.equal(at(.5), 1);
  assert.equal(at(.625), 2);
  assert.equal(at(.75), -1);
  assert.equal(at(2), -1);
});
