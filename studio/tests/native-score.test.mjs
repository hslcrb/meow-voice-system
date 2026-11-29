import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.mjs';

const raw = {version:1, voice:'human', sampleRate:48000, end:1.25, notes:[
  {start:.25,duration:.25,midi:64,lyric:'아'}, {start:.75,duration:.25,midi:67,lyric:'냥'.normalize('NFD')}
]};

test('native CHIMERA melody retains every note and scheduled rest', () => {
  const {score, melody} = core.chimeraScore(raw);
  assert.equal(score.notes[1].lyric, '냥'.normalize('NFD'));
  assert.deepEqual(melody, {bpm:60, t0:.25, lyrics:'아 냥', vibrato:0, notes:[[64,.25],[0,.25],[67,.25]]});
});

test('the bridge explicitly refuses policies the native prototype cannot preserve', () => {
  for (const score of [{...raw,voice:'hybrid'}, {...raw,articulation:'nasal'}, {...raw,sampleRate:44100},
    {...raw,notes:[{...raw.notes[0],midi:0}]}, {...raw,notes:[{...raw.notes[0],velocity:.3}]},
    {...raw,notes:[{...raw.notes[0],lyric:'앞뒤'}]}]) {
    assert.throws(() => core.chimeraScore(score), /네이티브/);
  }
});
